// Sunbird native helper for the Sunbird LLM Translate plugin.
// Embeds TinyTranslate's Indonesian->English packs and exposes the
// `phoenix.native.call` callback ABI. GPL-3.0-or-later.

use std::{
    ffi::c_void,
    fs,
    io::Read,
    path::PathBuf,
    sync::OnceLock,
};

use flate2::read::GzDecoder;
use tinytranslate::{TranslateOptions, Translator};

type Reply = unsafe extern "C" fn(*mut c_void, *const u8, usize);

static ENGINE: OnceLock<Result<Translator, String>> = OnceLock::new();
const CACHE_DIR: &str = "llmtranslate-tt-0.2.0-id-en-v1";

fn gunzip(bytes: &'static [u8]) -> Result<Vec<u8>, String> {
    let mut out = Vec::new();
    GzDecoder::new(bytes)
        .read_to_end(&mut out)
        .map_err(|error| format!("gunzip failed: {error}"))?;
    Ok(out)
}

fn extract_pack(dir: &PathBuf, name: &str, compressed: &'static [u8]) -> Result<PathBuf, String> {
    let path = dir.join(name);
    let expected = gunzip(compressed)?;
    if fs::metadata(&path).is_ok_and(|meta| meta.len() as usize == expected.len()) {
        return Ok(path);
    }
    let temporary = dir.join(format!(".{name}.{}.tmp", std::process::id()));
    fs::write(&temporary, &expected).map_err(|error| format!("write {name}: {error}"))?;
    fs::rename(&temporary, &path).map_err(|error| format!("save {name}: {error}"))?;
    Ok(path)
}

fn load_engine() -> Result<Translator, String> {
    // TinyTranslate's file loader streams tensors so peak memory stays lower
    // than keeping every decompressed pack in Rust buffers at once.
    let dir = std::env::temp_dir().join(CACHE_DIR);
    fs::create_dir_all(&dir).map_err(|error| format!("create cache dir: {error}"))?;
    let core = extract_pack(&dir, "core.ttpack", include_bytes!("../packs/core.ttpack.gz"))?;
    let id = extract_pack(&dir, "id.ttpack", include_bytes!("../packs/id.ttpack.gz"))?;
    let id_in = extract_pack(&dir, "id_in.ttpack", include_bytes!("../packs/id_in.ttpack.gz"))?;
    let en = extract_pack(&dir, "en.ttpack", include_bytes!("../packs/en.ttpack.gz"))?;
    let en_out = extract_pack(&dir, "en_out.ttpack", include_bytes!("../packs/en_out.ttpack.gz"))?;

    let mut id_en = Translator::load_files(core, id, id_in, en, en_out)
        .map_err(|error| format!("id->en load: {error}"))?;

    let threads = std::thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(1)
        .clamp(1, 4);
    id_en.set_threads(threads);
    Ok(id_en)
}

fn engine() -> &'static Result<Translator, String> {
    ENGINE.get_or_init(load_engine)
}

fn reply_bytes(reply: Reply, slot: *mut c_void, bytes: &[u8]) {
    // SAFETY: Sunbird passes a valid reply callback for the duration of this call.
    unsafe { reply(slot, bytes.as_ptr(), bytes.len()) };
}

fn translate(
    arg: *const u8,
    len: usize,
    reply: Reply,
    slot: *mut c_void,
) {
    let translator = match engine() {
        Ok(translator) => translator,
        Err(error) => {
            reply_bytes(reply, slot, error.as_bytes());
            return;
        }
    };
    if arg.is_null() && len != 0 {
        reply_bytes(reply, slot, b"invalid buffer");
        return;
    }
    // SAFETY: Sunbird calls this with a pointer and length for its argument string.
    let bytes = unsafe { std::slice::from_raw_parts(arg, len) };
    let text = match std::str::from_utf8(bytes) {
        Ok(text) => text,
        Err(_) => {
            reply_bytes(reply, slot, b"invalid UTF-8");
            return;
        }
    };
    let options = TranslateOptions {
        beam: 4,
        is_html: false,
        // Tested TinyTranslate's informal register bit: it fixed a couple of
        // phrase endings but caused regressions such as "rugpull" -> "rugbull"
        // and "rame banget" -> "super busty". Keep the model's default control.
        ctrl_mask: 0,
        ..Default::default()
    };
    let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        translator.translate_with_options(text, options)
    }));
    match result {
        Ok(out) => reply_bytes(reply, slot, out.as_bytes()),
        Err(_) => reply_bytes(reply, slot, b"translation panicked"),
    }
}

#[no_mangle]
pub extern "C" fn sunbird_native_init(_api: *const c_void) -> i32 {
    match engine() {
        Ok(_) => 0,
        Err(error) => {
            eprintln!("llmtranslate-tt-shim init failed: {error}");
            1
        }
    }
}

#[no_mangle]
pub unsafe extern "C" fn tt_translate_id_en(
    arg: *const u8,
    len: usize,
    reply: Reply,
    slot: *mut c_void,
) {
    translate(arg, len, reply, slot);
}
