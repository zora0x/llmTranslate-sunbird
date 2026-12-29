#!/usr/bin/env python3
"""End-to-end ctypes test for the TinyTranslate runtime shim.

Run against a throwaway HOME so the real plugin cache is untouched:

    rm -rf /tmp/tt-shim-test-home
    HOME=/tmp/tt-shim-test-home TT_SHIM_TEST_ISOLATED=1 \
        python3 native/cross/test_runtime.py --library dist/native/tt-shim-macos-universal.dylib --reset

Packs are read from /tmp/tt-packs (override with --packs) and downloaded from
the pinned TinyTranslate commit if missing. Nothing is written into the repo.
"""

from __future__ import annotations

import argparse
import base64
import ctypes
import hashlib
import json
import os
import platform
import shutil
import sys
import time
import urllib.request
from pathlib import Path

PACK_BASE_URL = (
    "https://raw.githubusercontent.com/dkaraush/tinytranslate/"
    "7a5531ca12c0712394664dd7dc9f94d888c9a6c5/models/"
)

PACK_SHA256 = {
    "core.ttpack.gz": "3c018c6c600e34404f85a8b31a82ffb93d2373e8672c84a063d5e667d8221d07",
    "id.ttpack.gz": "2d71a8b006829ccfc8bd283b66ad8e9d395fd5c85f890c7533a7b8eed4babcff",
    "id_in.ttpack.gz": "f5f5d558425ef2c9cfc54eaf6f88aa68c9ecda9facc79f0fe5d1bc58cc96c8f4",
    "id_out.ttpack.gz": "767e4406f87f222869a85aaf5c390f61fb8e52ec4202cf1ea89450d0e7c26e39",
    "en.ttpack.gz": "86a555b72fd433fd9e113449ac5d7ba07de886238d8c4177b2783f7f8fbda34b",
    "en_in.ttpack.gz": "3fa24794a4f2da8e5e7b62ca816a629f4e8b86a402beae0d3a28f9256f1761f7",
    "en_out.ttpack.gz": "ef7520183495692863a3308e9a60d87630ba10479b420b2e8e224f07fa6fc9a2",
}

# Minimal id -> en set needed by tt_activate (core + src + src_in + tgt + tgt_out).
REQUIRED_PACKS = [
    "core.ttpack.gz",
    "id.ttpack.gz",
    "id_in.ttpack.gz",
    "en.ttpack.gz",
    "en_out.ttpack.gz",
]
# The plugin downloads all three packs per language; adding these makes the
# status "languages" list complete and enables the en -> id pair switch.
EXTRA_PACKS = ["en_in.ttpack.gz", "id_out.ttpack.gz"]
ALL_PACKS = REQUIRED_PACKS + EXTRA_PACKS

SENTENCES = [
    ("Halo, apa kabar?", "Hi, how are you?"),
    ("Terima kasih banyak atas bantuannya.", "Thank you so much for your help."),
    ("Saya sedang belajar bahasa Inggris.", "I am learning English."),
    ("Apakah kamu tahu di mana stasiun kereta?", "Do you know where the train station is?"),
    ("Cuaca hari ini sangat panas.", "The weather is very hot today."),
]

STATUS_KEYS = {"cache_dir", "core", "packs", "languages", "active"}
JSON_FUNCTIONS = [
    "tt_status",
    "tt_put_begin",
    "tt_put_chunk",
    "tt_put_commit",
    "tt_put_abort",
    "tt_remove_language",
    "tt_activate",
]
ALL_FUNCTIONS = JSON_FUNCTIONS + ["tt_translate"]

REPLY = ctypes.CFUNCTYPE(
    None, ctypes.c_void_p, ctypes.POINTER(ctypes.c_uint8), ctypes.c_size_t
)


def require(condition: bool, label: str) -> None:
    if condition:
        print(f"[PASS] {label}", flush=True)
        return
    print(f"[FAIL] {label}", flush=True)
    raise SystemExit(1)


def expect_error(payload: dict, needle: str, label: str) -> None:
    error = payload.get("error")
    require(
        payload.get("ok") is False
        and isinstance(error, str)
        and needle.lower() in error.lower(),
        f"{label} (error={error!r})",
    )


def ensure_packs(packs_dir: Path) -> None:
    packs_dir.mkdir(parents=True, exist_ok=True)
    for name, expected in PACK_SHA256.items():
        path = packs_dir / name
        if path.is_file():
            actual = hashlib.sha256(path.read_bytes()).hexdigest()
            if actual == expected:
                continue
            print(f"cached {path} has wrong sha256 {actual}; re-downloading", flush=True)
        print(f"downloading {name} -> {path}", flush=True)
        tmp = path.with_name(path.name + ".download")
        with urllib.request.urlopen(PACK_BASE_URL + name, timeout=180) as response:
            with open(tmp, "wb") as handle:
                shutil.copyfileobj(response, handle)
        actual = hashlib.sha256(tmp.read_bytes()).hexdigest()
        if actual != expected:
            tmp.unlink(missing_ok=True)
            raise SystemExit(f"{name}: sha256 {actual} != expected {expected}")
        os.replace(tmp, path)


class Shim:
    def __init__(self, library: Path) -> None:
        self.library_path = library
        self.lib = ctypes.CDLL(str(library))
        self.lib.sunbird_native_init.argtypes = [ctypes.c_void_p]
        self.lib.sunbird_native_init.restype = ctypes.c_int
        self.functions = {}
        for name in ALL_FUNCTIONS:
            function = getattr(self.lib, name)
            function.argtypes = [
                ctypes.c_char_p,
                ctypes.c_size_t,
                REPLY,
                ctypes.c_void_p,
            ]
            function.restype = None
            self.functions[name] = function

    def init(self):
        return int(self.lib.sunbird_native_init(None))

    def raw(self, name: str, argument=b"") -> bytes:
        if isinstance(argument, str):
            argument = argument.encode("utf-8")
        elif isinstance(argument, bytearray):
            argument = bytes(argument)
        replies = []

        def on_reply(slot, data, length):
            replies.append(ctypes.string_at(data, length) if length else b"")

        callback = REPLY(on_reply)
        if argument:
            self.functions[name](argument, len(argument), callback, None)
        else:
            self.functions[name](None, 0, callback, None)
        if len(replies) != 1:
            raise AssertionError(f"{name}: reply callback fired {len(replies)} times")
        return replies[0]

    def json(self, name: str, argument=b"") -> dict:
        raw = self.raw(name, argument)
        try:
            value = json.loads(raw.decode("utf-8"))
        except Exception as error:  # noqa: BLE001 - report raw bytes on failure
            raise AssertionError(f"{name}: reply is not JSON UTF-8: {raw[:200]!r}") from error
        if not isinstance(value, dict):
            raise AssertionError(f"{name}: reply JSON is not an object: {value!r}")
        return value


def cache_dir_for(home: Path) -> Path:
    system = platform.system()
    if system == "Darwin":
        base = home / "Library" / "Caches"
    elif system == "Linux":
        base = Path(os.environ.get("XDG_CACHE_HOME", str(home / ".cache")))
    else:
        raise SystemExit(f"test_runtime.py has no cache location rule for {system}")
    return base / "llmtranslate" / "tinytranslate-0.2.0"


def upload_pack(shim: Shim, cache: Path, name: str, data: bytes, chunk_bytes: int) -> None:
    begin = shim.json("tt_put_begin", name)
    require(begin == {"ok": True}, f"tt_put_begin({name}) -> {{'ok': true}}")
    chunks = 0
    for offset in range(0, len(data), chunk_bytes):
        chunk = data[offset : offset + chunk_bytes]
        reply = shim.json("tt_put_chunk", base64.b64encode(chunk).decode("ascii"))
        if reply != {"ok": True}:
            raise AssertionError(f"tt_put_chunk({name} @ {offset}) failed: {reply!r}")
        chunks += 1
    commit = shim.json("tt_put_commit")
    digest = hashlib.sha256(data).hexdigest()
    require(
        set(commit) == {"ok", "bytes", "sha256"}
        and commit.get("ok") is True
        and commit.get("bytes") == len(data)
        and commit.get("sha256") == digest,
        f"tt_put_commit({name}) -> ok, bytes={len(data)}, sha256={digest}",
    )
    require(
        (cache / name).is_file() and (cache / name).read_bytes() == data,
        f"{name} on disk matches source ({chunks} base64 chunks of <= {chunk_bytes} bytes)",
    )


def temp_names(cache: Path) -> list[str]:
    return sorted(
        path.name
        for path in cache.iterdir()
        if path.name.startswith(".pack-upload-")
        or path.name.startswith(".tt-activate-")
        or path.name.endswith(".tmp")
        or (path.name.endswith(".ttpack") and not path.name.endswith(".ttpack.gz"))
    )


def main() -> int:
    parser = argparse.ArgumentParser()
    root = Path(__file__).resolve().parents[2]
    parser.add_argument(
        "--library",
        default=str(root / "dist/native/tt-shim-macos-universal.dylib"),
    )
    parser.add_argument("--packs", default="/tmp/tt-packs")
    parser.add_argument("--chunk-bytes", type=int, default=256 * 1024)
    parser.add_argument(
        "--reset",
        action="store_true",
        help="remove the isolated test cache before starting (requires TT_SHIM_TEST_ISOLATED=1)",
    )
    parser.add_argument("--keep-cache", action="store_true")
    args = parser.parse_args()

    home = Path(os.environ.get("HOME", ""))
    if not str(home):
        raise SystemExit("HOME is not set")
    cache = cache_dir_for(home)

    if args.reset:
        require(
            os.environ.get("TT_SHIM_TEST_ISOLATED") == "1",
            "--reset allowed only with TT_SHIM_TEST_ISOLATED=1 (throwaway HOME)",
        )
        require(
            cache.resolve().is_relative_to(home.expanduser().resolve()),
            f"test cache {cache} is inside the throwaway HOME",
        )
        if cache.exists():
            shutil.rmtree(cache)
    if cache.exists():
        raise SystemExit(
            f"{cache} already exists; run with --reset and a throwaway HOME so real packs are not touched"
        )

    packs_dir = Path(args.packs)
    ensure_packs(packs_dir)
    library = Path(args.library)
    if not library.is_file():
        raise SystemExit(f"library not found: {library}")
    print(f"library: {library} ({library.stat().st_size} bytes)", flush=True)

    # ---- load, init, initial status ---------------------------------------
    shim = Shim(library)
    require(shim.init() == 0, "sunbird_native_init(NULL) returns 0")
    initial = shim.json("tt_status")
    require(set(initial) == STATUS_KEYS, f"tt_status returns exactly {sorted(STATUS_KEYS)}")
    require(
        Path(initial["cache_dir"]) == cache,
        f"cache_dir is {cache}",
    )
    require(
        cache.is_dir(), "sunbird_native_init created the cache directory"
    )
    require(
        initial["core"] is False
        and initial["packs"] == []
        and initial["languages"] == []
        and initial["active"] is None,
        "fresh cache: core=false, packs=[], languages=[], active=null",
    )
    require(
        shim.json("tt_status", "ignored-argument") == initial,
        "tt_status ignores its argument",
    )
    require(shim.init() == 0, "second sunbird_native_init returns 0 (idempotent)")

    # ---- argument validation and error replies ----------------------------
    expect_error(
        shim.json("tt_put_chunk", base64.b64encode(b"x").decode("ascii")),
        "no active upload",
        "tt_put_chunk without a writer is a JSON error",
    )
    expect_error(
        shim.json("tt_put_commit"),
        "no active upload",
        "tt_put_commit without a writer is a JSON error",
    )
    require(
        shim.json("tt_put_abort") == {"ok": True},
        "tt_put_abort without a writer still returns {'ok': true}",
    )
    bad_names = [
        "../evil.ttpack.gz",
        "core.ttpack",
        "ID.ttpack.gz",
        "core_in.ttpack.gz",
        "core_out.ttpack.gz",
        "abcdefghijklmnopq.ttpack.gz",
        "bad_code.ttpack.gz",
        "x.ttpack.gzz",
        "",
    ]
    for bad in bad_names:
        expect_error(
            shim.json("tt_put_begin", bad),
            "invalid pack filename",
            f"tt_put_begin rejects {bad!r}",
        )
    for bad_json in ["not-json", "{}", '{"src":"id"}', '{"src":"id","tgt":"fr"}']:
        payload = shim.json("tt_activate", bad_json)
        if bad_json in ("not-json", "{}", '{"src":"id"}'):
            require(
                payload.get("ok") is False and isinstance(payload.get("error"), str),
                f"tt_activate rejects malformed/incomplete JSON {bad_json!r}",
            )
        else:
            expect_error(payload, "missing required packs", "tt_activate reports missing packs")
    require(
        shim.json("tt_status") == initial,
        "rejected inputs did not create files or change status",
    )

    # ---- writer replacement / abort / base64 handling ---------------------
    require(
        shim.json("tt_put_begin", "zz.ttpack.gz") == {"ok": True},
        "tt_put_begin(zz.ttpack.gz) -> ok",
    )
    require(
        shim.json("tt_put_chunk", base64.b64encode(b"abc").decode("ascii")) == {"ok": True},
        "tt_put_chunk accepts a base64 chunk",
    )
    require(
        shim.json("tt_put_begin", "yy.ttpack.gz") == {"ok": True},
        "a second tt_put_begin replaces the active writer",
    )
    require(
        len([p for p in cache.iterdir() if p.name.startswith(".pack-upload-")]) == 1,
        "replaced writer's temp file was removed (exactly one upload temp remains)",
    )
    expect_error(
        shim.json("tt_put_chunk", "!!!not-base64!!!"),
        "base64",
        "tt_put_chunk rejects invalid base64 without dropping the writer",
    )
    require(
        shim.json(
            "tt_put_chunk", base64.b64encode(b"hello").decode("ascii").rstrip("=")
        )
        == {"ok": True},
        "tt_put_chunk accepts unpadded base64",
    )
    require(shim.json("tt_put_abort") == {"ok": True}, "tt_put_abort -> {'ok': true}")
    require(temp_names(cache) == [], "tt_put_abort removed the partial temp file")
    require(shim.json("tt_put_abort") == {"ok": True}, "tt_put_abort is idempotent")

    # Commit a tiny arbitrary base pack and remove it again.
    require(
        shim.json("tt_put_begin", "zz.ttpack.gz") == {"ok": True},
        "tt_put_begin(zz.ttpack.gz) for a tiny commit",
    )
    require(
        shim.json("tt_put_chunk", base64.b64encode(b"hello world").decode("ascii"))
        == {"ok": True},
        "tt_put_chunk before tiny commit",
    )
    tiny = shim.json("tt_put_commit")
    tiny_sha = hashlib.sha256(b"hello world").hexdigest()
    require(
        tiny == {"ok": True, "bytes": 11, "sha256": tiny_sha},
        f"tt_put_commit reports bytes=11, sha256={tiny_sha}",
    )
    status = shim.json("tt_status")
    require(
        status["packs"] == ["zz.ttpack.gz"]
        and status["core"] is False
        and status["languages"] == []
        and status["active"] is None,
        "tt_status sees the committed base-only pack",
    )
    removed = shim.json("tt_remove_language", "zz")
    require(
        removed == {
            **{key: initial[key] for key in ("cache_dir", "core", "packs", "languages", "active")},
            "ok": True,
        },
        "tt_remove_language(zz) replies with status shape + ok:true and removes the pack",
    )
    require(
        not (cache / "zz.ttpack.gz").exists(),
        "removed base pack file is gone from cache",
    )

    # ---- upload the required id->en packs ----------------------------------
    chunk_overrides = {"id.ttpack.gz": 64 * 1024 + 7}
    for name in REQUIRED_PACKS:
        upload_pack(
            shim,
            cache,
            name,
            (packs_dir / name).read_bytes(),
            chunk_overrides.get(name, args.chunk_bytes),
        )
    status = shim.json("tt_status")
    require(status["core"] is True, "tt_status reports core=true after core upload")
    require(
        status["packs"] == sorted(REQUIRED_PACKS),
        "tt_status lists exactly the five required packs (sorted)",
    )
    require(
        status["languages"] == [],
        "languages is [] when no code has base+in+out (id lacks out, en lacks in)",
    )
    require(
        sorted(path.name for path in cache.iterdir())
        == sorted(REQUIRED_PACKS),
        "cache contains only the committed .ttpack.gz files",
    )

    # ---- full per-language install (as the JS plugin does) ----------------
    for name in EXTRA_PACKS:
        upload_pack(
            shim, cache, name, (packs_dir / name).read_bytes(), args.chunk_bytes
        )
    status = shim.json("tt_status")
    require(
        status["packs"] == sorted(ALL_PACKS),
        "tt_status lists all seven packs after full install",
    )
    require(
        status["languages"] == ["en", "id"],
        "languages reports ['en', 'id'] once base+in+out exist for each",
    )

    # ---- activation --------------------------------------------------------
    activated = shim.json("tt_activate", json.dumps({"src": "id", "tgt": "en"}))
    require(
        activated == {"ok": True, "active": {"src": "id", "tgt": "en"}},
        "tt_activate(id->en) -> ok with active pair",
    )
    status = shim.json("tt_status")
    require(
        status["active"] == {"src": "id", "tgt": "en"},
        "tt_status reports active id->en",
    )
    require(
        sorted(path.name for path in cache.iterdir()) == sorted(ALL_PACKS),
        "activation deleted temporary uncompressed .ttpack files",
    )
    require(temp_names(cache) == [], "no upload/unpack temp files remain after activation")

    # ---- translations ------------------------------------------------------
    translated = {}
    for source, expected in SENTENCES:
        started = time.monotonic()
        output = shim.raw("tt_translate", source).decode("utf-8")
        elapsed = time.monotonic() - started
        translated[source] = output
        require(
            output == expected,
            f"tt_translate id->en: {source!r} => {output!r} ({elapsed:.2f}s)",
        )
    require(
        shim.raw("tt_translate", b"") == b"",
        "tt_translate of empty input returns an empty reply",
    )

    # ---- second activation replaces the active translator ----------------
    again = shim.json("tt_activate", json.dumps({"src": "id", "tgt": "en"}))
    require(
        again == {"ok": True, "active": {"src": "id", "tgt": "en"}},
        "a second tt_activate(id->en) succeeds and replaces the active translator",
    )
    require(
        shim.raw("tt_translate", SENTENCES[0][0]).decode("utf-8")
        == translated[SENTENCES[0][0]],
        "translation after re-activation is identical",
    )
    switched = shim.json("tt_activate", json.dumps({"src": "en", "tgt": "id"}))
    require(
        switched == {"ok": True, "active": {"src": "en", "tgt": "id"}},
        "tt_activate(en->id) replaces the active pair with a different direction",
    )
    back = shim.raw("tt_translate", "Hello, how are you?").decode("utf-8")
    print(f"[INFO] en->id: 'Hello, how are you?' => {back!r}", flush=True)
    require(
        back == "Halo, apa kabar?",
        f"tt_translate en->id: 'Hello, how are you?' => {back!r}",
    )
    require(
        shim.json("tt_status")["active"] == {"src": "en", "tgt": "id"},
        "tt_status reports active en->id",
    )

    # ---- failed activation keeps the previous active pair ----------------
    failed = shim.json("tt_activate", json.dumps({"src": "en", "tgt": "fr"}))
    expect_error(failed, "missing required packs", "tt_activate with missing fr packs fails")
    require(
        shim.json("tt_status")["active"] == {"src": "en", "tgt": "id"},
        "failed activation keeps previous active en->id pair",
    )
    require(
        shim.raw("tt_translate", "Hello, how are you?").decode("utf-8") == back,
        "translation still uses the previous active translator after failed activation",
    )
    require(
        sorted(path.name for path in cache.iterdir()) == sorted(ALL_PACKS),
        "failed activation left no temporary .ttpack files",
    )

    # ---- removal clears active translator when it uses that language ------
    removed = shim.json("tt_remove_language", "en")
    require(
        removed.get("ok") is True
        and removed.get("active") is None
        and removed.get("languages") == ["id"]
        and removed.get("packs")
        == sorted(["core.ttpack.gz", "id.ttpack.gz", "id_in.ttpack.gz", "id_out.ttpack.gz"]),
        "tt_remove_language(en) deletes en packs, drops active en->id, leaves id complete",
    )
    require(
        not any((cache / f"en{suffix}").exists() for suffix in (".ttpack.gz", "_in.ttpack.gz", "_out.ttpack.gz")),
        "en base/in/out packs are gone from disk",
    )
    require(
        shim.raw("tt_translate", "Hello, how are you?") == b"",
        "tt_translate returns empty reply after active translator was dropped",
    )
    removed = shim.json("tt_remove_language", "id")
    require(
        removed.get("ok") is True
        and removed.get("active") is None
        and removed.get("packs") == ["core.ttpack.gz"]
        and removed.get("languages") == [],
        "tt_remove_language(id) leaves only core and languages=[]",
    )
    before = shim.json("tt_status")
    bad_remove = shim.json("tt_remove_language", "../evil")
    require(
        bad_remove.get("ok") is False
        and isinstance(bad_remove.get("error"), str)
        and all(bad_remove[key] == before[key] for key in STATUS_KEYS),
        "tt_remove_language rejects a path-like code and replies with unchanged status",
    )
    idempotent = shim.json("tt_remove_language", "en")
    require(
        idempotent.get("ok") is True
        and idempotent.get("packs") == ["core.ttpack.gz"]
        and idempotent.get("languages") == []
        and idempotent.get("active") is None,
        "tt_remove_language on an absent language is an idempotent ok",
    )

    if not args.keep_cache:
        shutil.rmtree(cache, ignore_errors=True)
        print(f"[PASS] removed isolated test cache {cache}", flush=True)

    print("ALL TESTS PASSED", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
