// Sunbird native runtime shim for the Sunbird LLM Translate plugin.
//
// The shared library embeds no model data. The host uploads compressed
// TinyTranslate packs (`*.ttpack.gz`) into the cache, then activates a
// language pair; activation decompresses the five required packs to temporary
// `.ttpack` files, loads them through `Translator::load_files`, and removes the
// temporary files. GPL-3.0-or-later.

use std::{
    collections::BTreeSet,
    ffi::c_void,
    fs::{self, File, OpenOptions},
    io::{self, BufReader, ErrorKind, Write},
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc, Mutex, MutexGuard,
    },
};

use base64::Engine as _;
use flate2::read::GzDecoder;
use sha2::{Digest, Sha256};
use tinytranslate::{TranslateOptions, Translator};

/// `sunbird_native_init` signature. The API pointer is unused (version 0).
type Reply = unsafe extern "C" fn(*mut c_void, *const u8, usize);

const CACHE_SUBDIR: &str = "llmtranslate";
const CACHE_VERSION: &str = "tinytranslate-0.2.0";
const PACK_SUFFIX: &str = ".ttpack.gz";
const CORE_PACK: &str = "core.ttpack.gz";
const MAX_CODE_LEN: usize = 16;

/// Distinguishes concurrently-created temp files inside this process.
static TEMP_SEQ: AtomicU64 = AtomicU64::new(0);

struct PutWriter {
    /// Validated final pack filename (e.g. `id_in.ttpack.gz`).
    name: String,
    tmp_path: PathBuf,
    file: File,
    hasher: Sha256,
    bytes: u64,
}

struct Active {
    src: String,
    tgt: String,
    translator: Translator,
}

struct State {
    active: Option<Arc<Active>>,
    put: Option<PutWriter>,
}

impl State {
    const fn new() -> Self {
        Self {
            active: None,
            put: None,
        }
    }
}

/// All mutable runtime state. The lock is held for control operations
/// (upload, activation, removal, status); translation clones the active
/// translator out from under the lock and runs without blocking the state.
static STATE: Mutex<State> = Mutex::new(State::new());

fn lock_state() -> MutexGuard<'static, State> {
    // A panic while a lock is held poisons it; recover so the library keeps
    // answering instead of panicking on every later call.
    STATE.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

fn cache_dir() -> PathBuf {
    // `dirs` follows the platform cache convention (Library/Caches on Apple
    // platforms, %LOCALAPPDATA% on Windows, $XDG_CACHE_HOME / ~/.cache on
    // Linux). Some mobile sandboxes expose no cache base; fall back to the
    // process temp directory rather than failing every operation.
    let base = dirs::cache_dir().unwrap_or_else(std::env::temp_dir);
    base.join(CACHE_SUBDIR).join(CACHE_VERSION)
}

fn hex(bytes: &[u8]) -> String {
    const DIGITS: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        out.push(DIGITS[(byte >> 4) as usize] as char);
        out.push(DIGITS[(byte & 0x0f) as usize] as char);
    }
    out
}

/// Language code: lowercase ASCII, digits, and `-`, 1..=16 characters.
/// `core` is reserved for the shared pack and cannot be a language code.
fn is_language_code(code: &str) -> bool {
    let bytes = code.as_bytes();
    !bytes.is_empty()
        && bytes.len() <= MAX_CODE_LEN
        && code != "core"
        && bytes
            .iter()
            .all(|&b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

/// Accepts `core.ttpack.gz` or `<code>[_in|_out].ttpack.gz`.
fn is_allowed_pack_name(name: &str) -> bool {
    if name == CORE_PACK {
        return true;
    }
    let Some(stem) = name.strip_suffix(PACK_SUFFIX) else {
        return false;
    };
    match stem
        .strip_suffix("_in")
        .or_else(|| stem.strip_suffix("_out"))
    {
        Some(code) => is_language_code(code),
        None => is_language_code(stem),
    }
}

fn json_bytes(value: serde_json::Value) -> Vec<u8> {
    serde_json::to_vec(&value).unwrap_or_else(|_| {
        b"{\"ok\":false,\"error\":\"could not encode JSON reply\"}".to_vec()
    })
}

fn ok_json() -> Vec<u8> {
    json_bytes(serde_json::json!({ "ok": true }))
}

fn error_json(message: impl Into<String>) -> Vec<u8> {
    json_bytes(serde_json::json!({ "ok": false, "error": message.into() }))
}

fn status_value(state: &State) -> serde_json::Value {
    let dir = cache_dir();
    let mut packs: Vec<String> = Vec::new();
    match fs::read_dir(&dir) {
        Ok(entries) => {
            for entry in entries.flatten() {
                let is_allowed = entry
                    .file_name()
                    .to_str()
                    .map(is_allowed_pack_name)
                    .unwrap_or(false);
                if is_allowed && entry.path().is_file() {
                    if let Some(name) = entry.file_name().to_str() {
                        packs.push(name.to_string());
                    }
                }
            }
        }
        Err(_) => {
            // Missing/unreadable cache: report an empty pack set.
        }
    }
    packs.sort();

    let present: BTreeSet<&str> = packs.iter().map(String::as_str).collect();
    let mut languages: Vec<String> = Vec::new();
    for name in &packs {
        let Some(stem) = name.strip_suffix(PACK_SUFFIX) else {
            continue;
        };
        if stem == "core" || stem.ends_with("_in") || stem.ends_with("_out") {
            continue;
        }
        if present.contains(format!("{stem}_in{PACK_SUFFIX}").as_str())
            && present.contains(format!("{stem}_out{PACK_SUFFIX}").as_str())
        {
            languages.push(stem.to_string());
        }
    }
    languages.sort();
    languages.dedup();

    let active = state
        .active
        .as_ref()
        .map(|active| serde_json::json!({ "src": active.src, "tgt": active.tgt }));

    serde_json::json!({
        "cache_dir": dir.to_string_lossy(),
        "core": present.contains(CORE_PACK),
        "packs": packs,
        "languages": languages,
        "active": active,
    })
}

/// Same shape as `tt_status`, plus `ok` and an optional `error`.
fn status_with_ok(state: &State, ok: bool, error: Option<String>) -> Vec<u8> {
    let mut value = status_value(state);
    if let Some(object) = value.as_object_mut() {
        object.insert("ok".to_string(), serde_json::Value::Bool(ok));
        if let Some(error) = error {
            object.insert("error".to_string(), serde_json::Value::String(error));
        }
    }
    json_bytes(value)
}

/// Run `body`, containing any panic so unwinding never crosses the C ABI.
fn guarded<F: FnOnce() -> Vec<u8>>(fallback: &'static [u8], body: F) -> Vec<u8> {
    match std::panic::catch_unwind(std::panic::AssertUnwindSafe(body)) {
        Ok(bytes) => bytes,
        Err(_) => {
            eprintln!("llmtranslate-tt-shim: internal panic caught at FFI boundary");
            fallback.to_vec()
        }
    }
}

fn reply_bytes(reply: Reply, slot: *mut c_void, bytes: &[u8]) {
    // SAFETY: Sunbird passes a valid reply callback and slot for this call.
    unsafe { reply(slot, bytes.as_ptr(), bytes.len()) };
}

/// Copy the argument bytes for the duration of this FFI call.
unsafe fn argument<'a>(arg: *const u8, len: usize) -> Result<&'a [u8], String> {
    if len == 0 {
        return Ok(&[]);
    }
    if arg.is_null() {
        return Err("null argument pointer with non-zero length".to_string());
    }
    Ok(std::slice::from_raw_parts(arg, len))
}

fn decode_base64(encoded: &str) -> Result<Vec<u8>, String> {
    // Accept line-wrapped base64 and either padded or unpadded input.
    let cleaned: String = encoded
        .chars()
        .filter(|c| !c.is_ascii_whitespace())
        .collect();
    if cleaned.is_empty() {
        return Ok(Vec::new());
    }
    let bytes = cleaned.as_bytes();
    base64::engine::general_purpose::STANDARD
        .decode(bytes)
        .or_else(|_| base64::engine::general_purpose::STANDARD_NO_PAD.decode(bytes))
        .map_err(|error| format!("invalid base64 chunk: {error}"))
}

/// Create a new uniquely-named file inside `dir`.
fn create_unique_temp(dir: &Path, prefix: &str, suffix: &str) -> io::Result<(PathBuf, File)> {
    let pid = std::process::id();
    for _ in 0..32 {
        let seq = TEMP_SEQ.fetch_add(1, Ordering::Relaxed);
        let path = dir.join(format!("{prefix}{pid}-{seq}{suffix}"));
        match OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(file) => return Ok((path, file)),
            Err(error) if error.kind() == ErrorKind::AlreadyExists => continue,
            Err(error) => return Err(error),
        }
    }
    Err(io::Error::new(
        ErrorKind::AlreadyExists,
        "could not allocate a unique temporary file name",
    ))
}

fn discard_put(writer: PutWriter) {
    let PutWriter {
        tmp_path, file, ..
    } = writer;
    // Close the handle first: Windows cannot delete an open file.
    drop(file);
    if let Err(error) = fs::remove_file(&tmp_path) {
        if error.kind() != ErrorKind::NotFound {
            eprintln!(
                "llmtranslate-tt-shim: could not remove temp {}: {error}",
                tmp_path.display()
            );
        }
    }
}

/// Removes every unpacked `.ttpack` temp file when activation ends, on both
/// success and error paths.
#[derive(Default)]
struct TempFiles {
    paths: Vec<PathBuf>,
}

impl Drop for TempFiles {
    fn drop(&mut self) {
        for path in self.paths.drain(..) {
            if let Err(error) = fs::remove_file(&path) {
                if error.kind() != ErrorKind::NotFound {
                    eprintln!(
                        "llmtranslate-tt-shim: could not remove temp {}: {error}",
                        path.display()
                    );
                }
            }
        }
    }
}

fn unpack_pack(
    dir: &Path,
    compressed_name: &str,
    temp_files: &mut TempFiles,
) -> Result<PathBuf, String> {
    let compressed_path = dir.join(compressed_name);
    let source =
        File::open(&compressed_path).map_err(|error| format!("open {compressed_name}: {error}"))?;
    let (temp_path, mut output) = create_unique_temp(dir, ".tt-activate-", ".ttpack")
        .map_err(|error| format!("create temp file for {compressed_name}: {error}"))?;
    // Register before writing so a failure removes the partial file.
    temp_files.paths.push(temp_path.clone());

    let mut decoder = GzDecoder::new(BufReader::new(source));
    io::copy(&mut decoder, &mut output)
        .map_err(|error| format!("decompress {compressed_name}: {error}"))?;
    output
        .flush()
        .map_err(|error| format!("flush unpacked {compressed_name}: {error}"))?;
    // `output` closes here, before `load_files` opens the temp path.
    Ok(temp_path)
}

fn handle_status() -> Vec<u8> {
    let state = lock_state();
    json_bytes(status_value(&state))
}

fn handle_put_begin(args: &[u8]) -> Vec<u8> {
    let name = match std::str::from_utf8(args) {
        Ok(text) => text.trim(),
        Err(_) => return error_json("pack filename must be UTF-8"),
    };
    if !is_allowed_pack_name(name) {
        return error_json(format!("invalid pack filename: {name}"));
    }
    let dir = cache_dir();
    if let Err(error) = fs::create_dir_all(&dir) {
        return error_json(format!("create cache dir {}: {error}", dir.display()));
    }

    let mut state = lock_state();
    // Only one upload may be active. A new valid begin replaces (aborts) a
    // previous unfinished upload.
    if let Some(previous) = state.put.take() {
        eprintln!(
            "llmtranslate-tt-shim: aborting unfinished upload {} for new upload {name}",
            previous.name
        );
        discard_put(previous);
    }

    let (tmp_path, file) = match create_unique_temp(&dir, ".pack-upload-", ".tmp") {
        Ok(created) => created,
        Err(error) => return error_json(format!("create temp file for {name}: {error}")),
    };
    state.put = Some(PutWriter {
        name: name.to_string(),
        tmp_path,
        file,
        hasher: Sha256::new(),
        bytes: 0,
    });
    ok_json()
}

fn handle_put_chunk(args: &[u8]) -> Vec<u8> {
    let encoded = match std::str::from_utf8(args) {
        Ok(text) => text,
        Err(_) => return error_json("chunk argument must be a base64 UTF-8 string"),
    };
    let data = match decode_base64(encoded) {
        Ok(data) => data,
        Err(error) => return error_json(error),
    };

    let mut state = lock_state();
    let Some(writer) = state.put.as_mut() else {
        return error_json("no active upload; call tt_put_begin first");
    };
    let write_error = match writer.file.write_all(&data) {
        Ok(()) => {
            writer.hasher.update(&data);
            writer.bytes += data.len() as u64;
            None
        }
        Err(error) => Some(error),
    };
    if let Some(error) = write_error {
        // A partial write leaves the temp file unusable; discard it.
        if let Some(failed) = state.put.take() {
            discard_put(failed);
        }
        return error_json(format!("write chunk: {error}"));
    }
    ok_json()
}

fn handle_put_commit() -> Vec<u8> {
    let mut state = lock_state();
    let Some(mut writer) = state.put.take() else {
        return error_json("no active upload; call tt_put_begin first");
    };
    if let Err(error) = writer.file.flush() {
        discard_put(writer);
        return error_json(format!("flush pack: {error}"));
    }
    if let Err(error) = writer.file.sync_all() {
        discard_put(writer);
        return error_json(format!("sync pack: {error}"));
    }
    // Close before rename (required on Windows).
    drop(writer.file);

    let dir = cache_dir();
    let final_path = dir.join(&writer.name);
    let digest = std::mem::take(&mut writer.hasher).finalize();
    let sha256 = hex(&digest);
    match fs::rename(&writer.tmp_path, &final_path) {
        Ok(()) => json_bytes(serde_json::json!({
            "ok": true,
            "bytes": writer.bytes,
            "sha256": sha256,
        })),
        Err(error) => {
            let _ = fs::remove_file(&writer.tmp_path);
            error_json(format!(
                "rename {} into place: {error}",
                writer.name
            ))
        }
    }
}

fn handle_put_abort() -> Vec<u8> {
    let mut state = lock_state();
    if let Some(writer) = state.put.take() {
        discard_put(writer);
    }
    ok_json()
}

fn handle_remove_language(args: &[u8]) -> Vec<u8> {
    let mut state = lock_state();
    let code = match std::str::from_utf8(args) {
        Ok(text) => text.trim(),
        Err(_) => return status_with_ok(&state, false, Some("language code must be UTF-8".to_string())),
    };
    if !is_language_code(code) {
        return status_with_ok(
            &state,
            false,
            Some(format!("invalid language code: {code}")),
        );
    }

    let dir = cache_dir();
    let mut errors: Vec<String> = Vec::new();
    for name in [
        format!("{code}{PACK_SUFFIX}"),
        format!("{code}_in{PACK_SUFFIX}"),
        format!("{code}_out{PACK_SUFFIX}"),
    ] {
        match fs::remove_file(dir.join(&name)) {
            Ok(()) => {}
            Err(error) if error.kind() == ErrorKind::NotFound => {}
            Err(error) => errors.push(format!("remove {name}: {error}")),
        }
    }

    // Drop the in-memory translator when it uses the removed language. Any
    // translation already in flight keeps its own Arc until it finishes.
    let uses_removed = state
        .active
        .as_ref()
        .is_some_and(|active| active.src == code || active.tgt == code);
    if uses_removed {
        state.active = None;
    }

    if errors.is_empty() {
        status_with_ok(&state, true, None)
    } else {
        status_with_ok(&state, false, Some(errors.join("; ")))
    }
}

fn handle_activate(args: &[u8]) -> Vec<u8> {
    let request: serde_json::Value = match serde_json::from_slice(args) {
        Ok(value) => value,
        Err(error) => return error_json(format!("invalid activation JSON: {error}")),
    };
    let src = match request.get("src").and_then(|value| value.as_str()) {
        Some(text) => text.trim(),
        None => return error_json("activation JSON requires string field \"src\""),
    };
    let tgt = match request.get("tgt").and_then(|value| value.as_str()) {
        Some(text) => text.trim(),
        None => return error_json("activation JSON requires string field \"tgt\""),
    };
    if !is_language_code(src) {
        return error_json(format!("invalid source language code: {src}"));
    }
    if !is_language_code(tgt) {
        return error_json(format!("invalid target language code: {tgt}"));
    }

    // Serialize activation with uploads, removal, status, and other
    // activations. Translation only holds the lock long enough to clone the
    // active Arc, so it continues on the previous translator meanwhile.
    let mut state = lock_state();
    let dir = cache_dir();
    if let Err(error) = fs::create_dir_all(&dir) {
        return error_json(format!("create cache dir {}: {error}", dir.display()));
    }

    let src_pack = format!("{src}{PACK_SUFFIX}");
    let src_in_pack = format!("{src}_in{PACK_SUFFIX}");
    let tgt_pack = format!("{tgt}{PACK_SUFFIX}");
    let tgt_out_pack = format!("{tgt}_out{PACK_SUFFIX}");
    let required = [
        CORE_PACK,
        src_pack.as_str(),
        src_in_pack.as_str(),
        tgt_pack.as_str(),
        tgt_out_pack.as_str(),
    ];

    let missing: Vec<&str> = required
        .iter()
        .copied()
        .filter(|name| !dir.join(name).is_file())
        .collect();
    if !missing.is_empty() {
        return error_json(format!(
            "missing required packs: {}",
            missing.join(", ")
        ));
    }

    // Decompress each distinct compressed pack once (src == tgt shares one).
    let mut temp_files = TempFiles::default();
    let mut unpacked: Vec<(&str, PathBuf)> = Vec::new();
    for name in required {
        if unpacked.iter().any(|(existing, _)| *existing == name) {
            continue;
        }
        match unpack_pack(&dir, name, &mut temp_files) {
            Ok(path) => unpacked.push((name, path)),
            Err(error) => return error_json(error),
        }
    }
    let path_for = |name: &str| -> Result<PathBuf, String> {
        unpacked
            .iter()
            .find(|(existing, _)| *existing == name)
            .map(|(_, path)| path.clone())
            .ok_or_else(|| format!("internal error: {name} was not unpacked"))
    };
    let core_path = match path_for(CORE_PACK) {
        Ok(path) => path,
        Err(error) => return error_json(error),
    };
    let src_path = match path_for(&src_pack) {
        Ok(path) => path,
        Err(error) => return error_json(error),
    };
    let src_in_path = match path_for(&src_in_pack) {
        Ok(path) => path,
        Err(error) => return error_json(error),
    };
    let tgt_path = match path_for(&tgt_pack) {
        Ok(path) => path,
        Err(error) => return error_json(error),
    };
    let tgt_out_path = match path_for(&tgt_out_pack) {
        Ok(path) => path,
        Err(error) => return error_json(error),
    };

    // Loading can take a few hundred ms; this is synchronous by design and the
    // previous active translator stays installed until the new one succeeds.
    let mut translator = match Translator::load_files(
        &core_path,
        &src_path,
        &src_in_path,
        &tgt_path,
        &tgt_out_path,
    ) {
        Ok(translator) => translator,
        Err(error) => return error_json(format!("load {src}->{tgt}: {error}")),
    };
    let threads = std::thread::available_parallelism()
        .map(|count| count.get())
        .unwrap_or(1)
        .clamp(1, 4);
    translator.set_threads(threads);

    state.active = Some(Arc::new(Active {
        src: src.to_string(),
        tgt: tgt.to_string(),
        translator,
    }));
    // Delete uncompressed copies now that TinyTranslate has loaded them.
    drop(temp_files);
    json_bytes(serde_json::json!({
        "ok": true,
        "active": { "src": src, "tgt": tgt },
    }))
}

fn handle_translate(args: &[u8]) -> Vec<u8> {
    let text = match std::str::from_utf8(args) {
        Ok(text) => text,
        // Translation replies are raw bytes, so invalid input yields no output.
        Err(_) => return Vec::new(),
    };
    let active = {
        let state = lock_state();
        state.active.clone()
    };
    let Some(active) = active else {
        return Vec::new();
    };
    let options = TranslateOptions {
        beam: 4,
        is_html: false,
        ctrl_mask: 0,
        ..Default::default()
    };
    match std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        active.translator.translate_with_options(text, options)
    })) {
        Ok(translated) => translated.into_bytes(),
        Err(_) => {
            eprintln!("llmtranslate-tt-shim: translation panicked; returning empty reply");
            Vec::new()
        }
    }
}

// ---------------------------------------------------------------------------
// Exported Sunbird native API
// ---------------------------------------------------------------------------

#[no_mangle]
pub extern "C" fn sunbird_native_init(_api: *const c_void) -> i32 {
    // No model load here: only make sure the cache directory exists.
    let _ = std::panic::catch_unwind(|| {
        let dir = cache_dir();
        if let Err(error) = fs::create_dir_all(&dir) {
            eprintln!(
                "llmtranslate-tt-shim: could not create cache dir {}: {error}",
                dir.display()
            );
        }
    });
    0
}

#[no_mangle]
pub unsafe extern "C" fn tt_status(
    _arg: *const u8,
    _len: usize,
    reply: Reply,
    slot: *mut c_void,
) {
    const FALLBACK: &[u8] =
        br#"{"cache_dir":"","core":false,"packs":[],"languages":[],"active":null}"#;
    let bytes = guarded(FALLBACK, handle_status);
    reply_bytes(reply, slot, &bytes);
}

#[no_mangle]
pub unsafe extern "C" fn tt_put_begin(
    arg: *const u8,
    len: usize,
    reply: Reply,
    slot: *mut c_void,
) {
    const FALLBACK: &[u8] = br#"{"ok":false,"error":"internal panic"}"#;
    let bytes = guarded(FALLBACK, || match argument(arg, len) {
        Ok(args) => handle_put_begin(args),
        Err(error) => error_json(error),
    });
    reply_bytes(reply, slot, &bytes);
}

#[no_mangle]
pub unsafe extern "C" fn tt_put_chunk(
    arg: *const u8,
    len: usize,
    reply: Reply,
    slot: *mut c_void,
) {
    const FALLBACK: &[u8] = br#"{"ok":false,"error":"internal panic"}"#;
    let bytes = guarded(FALLBACK, || match argument(arg, len) {
        Ok(args) => handle_put_chunk(args),
        Err(error) => error_json(error),
    });
    reply_bytes(reply, slot, &bytes);
}

#[no_mangle]
pub unsafe extern "C" fn tt_put_commit(
    _arg: *const u8,
    _len: usize,
    reply: Reply,
    slot: *mut c_void,
) {
    const FALLBACK: &[u8] = br#"{"ok":false,"error":"internal panic"}"#;
    let bytes = guarded(FALLBACK, handle_put_commit);
    reply_bytes(reply, slot, &bytes);
}

#[no_mangle]
pub unsafe extern "C" fn tt_put_abort(
    _arg: *const u8,
    _len: usize,
    reply: Reply,
    slot: *mut c_void,
) {
    const FALLBACK: &[u8] = br#"{"ok":false,"error":"internal panic"}"#;
    let bytes = guarded(FALLBACK, handle_put_abort);
    reply_bytes(reply, slot, &bytes);
}

#[no_mangle]
pub unsafe extern "C" fn tt_remove_language(
    arg: *const u8,
    len: usize,
    reply: Reply,
    slot: *mut c_void,
) {
    const FALLBACK: &[u8] = br#"{"cache_dir":"","core":false,"packs":[],"languages":[],"active":null,"ok":false,"error":"internal panic"}"#;
    let bytes = guarded(FALLBACK, || match argument(arg, len) {
        Ok(args) => handle_remove_language(args),
        Err(error) => {
            let state = lock_state();
            status_with_ok(&state, false, Some(error))
        }
    });
    reply_bytes(reply, slot, &bytes);
}

#[no_mangle]
pub unsafe extern "C" fn tt_activate(
    arg: *const u8,
    len: usize,
    reply: Reply,
    slot: *mut c_void,
) {
    const FALLBACK: &[u8] = br#"{"ok":false,"error":"internal panic"}"#;
    let bytes = guarded(FALLBACK, || match argument(arg, len) {
        Ok(args) => handle_activate(args),
        Err(error) => error_json(error),
    });
    reply_bytes(reply, slot, &bytes);
}

#[no_mangle]
pub unsafe extern "C" fn tt_translate(
    arg: *const u8,
    len: usize,
    reply: Reply,
    slot: *mut c_void,
) {
    // Translation replies are raw UTF-8 text; on failure reply empty.
    const FALLBACK: &[u8] = b"";
    let bytes = guarded(FALLBACK, || match argument(arg, len) {
        Ok(args) => handle_translate(args),
        Err(_) => Vec::new(),
    });
    reply_bytes(reply, slot, &bytes);
}
