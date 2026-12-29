#!/usr/bin/env bash
# Cross-build the TinyTranslate runtime shim and regenerate native/RELEASE.json.
#
# Targets:
#   windows-x64    x86_64-pc-windows-gnu   -> dist/native/tt-shim-windows-x64.dll  (cargo-zigbuild)
#   linux-x64      x86_64-unknown-linux-gnu -> dist/native/tt-shim-linux-x64.so   (cargo-zigbuild, glibc 2.17)
#   android-arm64  aarch64-linux-android   -> dist/native/tt-shim-android-arm64.so (Android NDK clang; cargo-zigbuild fallback)
#   ios-arm64      aarch64-apple-ios       -> dist/native/tt-shim-ios-arm64.so    (cargo + Xcode linker)
#   macos-universal (on Darwin, unless SKIP_MACOS=1) via scripts/build-native.sh.
#
# The shim embeds no model packs. A failing target is recorded in
# native/cross/blockers.json with the captured error and the remaining targets
# still build; native/RELEASE.json then marks it "blocked".
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TARGET_DIR="$ROOT/native/tt-shim/target"
OUT_DIR="$ROOT/dist/native"
MANIFEST="$ROOT/native/cross/write-release.mjs"
BLOCKERS="$ROOT/native/cross/blockers.json"
LOG_DIR="${TMPDIR:-/tmp}/llmtranslate-native-build"
SKIP_MACOS="${SKIP_MACOS:-0}"

mkdir -p "$OUT_DIR" "$LOG_DIR" "$(dirname "$BLOCKERS")"
if [ ! -f "$BLOCKERS" ]; then
    printf '{}\n' >"$BLOCKERS"
fi

blocker_set() {
    node -e '
const fs = require("node:fs");
const [file, key, error] = process.argv.slice(1);
let data = {};
try { data = JSON.parse(fs.readFileSync(file, "utf8")); } catch {}
data[key] = error;
fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
' "$BLOCKERS" "$1" "$2"
}

blocker_clear() {
    node -e '
const fs = require("node:fs");
const [file, key] = process.argv.slice(1);
let data = {};
try { data = JSON.parse(fs.readFileSync(file, "utf8")); } catch {}
delete data[key];
fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
' "$BLOCKERS" "$1"
}

ensure_target() {
    local target="$1"
    if ! rustup target list --installed | grep -qx "$target"; then
        echo "==> rustup target add $target"
        rustup target add "$target" || true
    fi
}

# Run one build command from the crate directory, logging output. Returns
# non-zero after capturing a compact error into native/cross/blockers.json.
attempt() {
    local key="$1"
    shift
    local log="$LOG_DIR/$key.log"
    local status=0
    echo "==> $key: $*"
    ( cd "$ROOT/native/tt-shim" && "$@" ) >"$log" 2>&1 || status=$?
    if [ "$status" -ne 0 ]; then
        local err
        err="$(grep -E 'error(\[|:)|error: |cannot find|failed to|undefined reference|ld: |zig: |No such file' "$log" | tail -n 8 | tr '\n' ' ' | sed 's/[[:space:]]\+/ /g' | cut -c1-1500)"
        if [ -z "$err" ]; then
            err="$(tail -n 8 "$log" | tr '\n' ' ' | sed 's/[[:space:]]\+/ /g' | cut -c1-1500)"
        fi
        echo "BLOCKED $key (exit $status): $err" >&2
        echo "----- last lines of $log -----" >&2
        tail -n 25 "$log" >&2
        echo "------------------------------" >&2
        blocker_set "$key" "exit $status: $err"
        return 1
    fi
    return 0
}

# Copy a successfully built binary into dist/native and clear any old blocker.
publish() {
    local key="$1" built="$2" out="$3"
    if [ ! -f "$built" ]; then
        echo "BLOCKED $key: build succeeded but $built is missing" >&2
        blocker_set "$key" "build succeeded but artifact $built is missing"
        return 1
    fi
    if ! cp -f "$built" "$OUT_DIR/$out"; then
        echo "BLOCKED $key: could not copy $built to $OUT_DIR/$out" >&2
        blocker_set "$key" "could not copy $built to $OUT_DIR/$out"
        return 1
    fi
    blocker_clear "$key"
    echo "built $OUT_DIR/$out"
    return 0
}

# ---------------------------------------------------------------------------
# macOS universal (best effort; failure is recorded and cross targets continue)
# ---------------------------------------------------------------------------
if [ "$SKIP_MACOS" != "1" ]; then
    if [ "$(uname -s)" = "Darwin" ]; then
        if bash "$ROOT/scripts/build-native.sh" >"$LOG_DIR/macos-universal.log" 2>&1; then
            blocker_clear "macos-universal"
            echo "built $OUT_DIR/tt-shim-macos-universal.dylib"
        else
            status=$?
            err="$(grep -E 'error(\[|:)|error: |cannot find|failed to|ld: |lipo: ' "$LOG_DIR/macos-universal.log" | tail -n 6 | tr '\n' ' ' | sed 's/[[:space:]]\+/ /g' | cut -c1-1500)"
            [ -n "$err" ] || err="$(tail -n 8 "$LOG_DIR/macos-universal.log" | tr '\n' ' ' | cut -c1-1500)"
            echo "BLOCKED macos-universal (exit $status): $err" >&2
            tail -n 25 "$LOG_DIR/macos-universal.log" >&2
            blocker_set "macos-universal" "exit $status: $err"
        fi
    else
        echo "==> skipping macos-universal (build-native.sh needs macOS)" >&2
    fi
else
    echo "==> SKIP_MACOS=1: not rebuilding macos-universal"
fi

# ---------------------------------------------------------------------------
# windows-x64 (PE32+ DLL, mingw ABI via zig)
# ---------------------------------------------------------------------------
ensure_target x86_64-pc-windows-gnu
if attempt windows-x64 cargo zigbuild --release --locked --target x86_64-pc-windows-gnu; then
    publish windows-x64 \
        "$TARGET_DIR/x86_64-pc-windows-gnu/release/llmtranslate_tt_shim.dll" \
        "tt-shim-windows-x64.dll" || true
fi

# ---------------------------------------------------------------------------
# linux-x64 (ELF x86_64 shared object; glibc 2.17 baseline via zig)
# ---------------------------------------------------------------------------
ensure_target x86_64-unknown-linux-gnu
if attempt linux-x64 cargo zigbuild --release --locked --target x86_64-unknown-linux-gnu.2.17; then
    # cargo-zigbuild keeps the unversioned target directory for the triple.
    linux_built=""
    for candidate in \
        "$TARGET_DIR/x86_64-unknown-linux-gnu/release/libllmtranslate_tt_shim.so" \
        "$TARGET_DIR/x86_64-unknown-linux-gnu.2.17/release/libllmtranslate_tt_shim.so"; do
        if [ -f "$candidate" ]; then
            linux_built="$candidate"
            break
        fi
    done
    if [ -n "$linux_built" ]; then
        publish linux-x64 "$linux_built" "tt-shim-linux-x64.so" || true
    else
        echo "BLOCKED linux-x64: built .so not found under $TARGET_DIR" >&2
        blocker_set "linux-x64" "build succeeded but libllmtranslate_tt_shim.so not found under $TARGET_DIR/x86_64-unknown-linux-gnu*/release"
    fi
fi

# ---------------------------------------------------------------------------
# android-arm64 (ELF aarch64 shared object, bionic ABI)
#
# cargo-zigbuild's bundled zig does not ship the Android platform libraries
# (libdl/liblog/libm), so prefer an installed Android NDK's clang wrapper and
# fall back to cargo-zigbuild (useful only where zig can see a sysroot).
# ---------------------------------------------------------------------------
ensure_target aarch64-linux-android

find_android_clang() {
    local ndk clang
    for ndk in \
        "${ANDROID_NDK_HOME:-}" \
        "${ANDROID_NDK_ROOT:-}" \
        "/opt/homebrew/share/android-ndk" \
        "/usr/local/share/android-ndk" \
        "$HOME"/Library/Android/sdk/ndk/* \
        "$HOME"/Android/Sdk/ndk/* \
        "${ANDROID_HOME:-}"/ndk/* \
        "${ANDROID_SDK_ROOT:-}"/ndk/*; do
        [ -n "$ndk" ] || continue
        for clang in "$ndk"/toolchains/llvm/prebuilt/*/bin/aarch64-linux-android24-clang; do
            if [ -x "$clang" ]; then
                printf '%s\n' "$clang"
                return 0
            fi
        done
    done
    return 1
}

ANDROID_CLANG="$(find_android_clang || true)"
if [ -n "$ANDROID_CLANG" ]; then
    echo "==> android-arm64: using Android NDK clang $ANDROID_CLANG (API 24)"
    if attempt android-arm64 env \
        CARGO_TARGET_AARCH64_LINUX_ANDROID_LINKER="$ANDROID_CLANG" \
        cargo build --release --locked --target aarch64-linux-android; then
        publish android-arm64 \
            "$TARGET_DIR/aarch64-linux-android/release/libllmtranslate_tt_shim.so" \
            "tt-shim-android-arm64.so" || true
    fi
elif attempt android-arm64 cargo zigbuild --release --locked --target aarch64-linux-android; then
    publish android-arm64 \
        "$TARGET_DIR/aarch64-linux-android/release/libllmtranslate_tt_shim.so" \
        "tt-shim-android-arm64.so" || true
fi

# ---------------------------------------------------------------------------
# ios-arm64 (Mach-O dylib for iOS; saved with .so filename by convention)
# ---------------------------------------------------------------------------
if [ "$(uname -s)" = "Darwin" ]; then
    ensure_target aarch64-apple-ios
    if attempt ios-arm64 env IPHONEOS_DEPLOYMENT_TARGET=13.0 cargo build --release --locked --target aarch64-apple-ios; then
        publish ios-arm64 \
            "$TARGET_DIR/aarch64-apple-ios/release/libllmtranslate_tt_shim.dylib" \
            "tt-shim-ios-arm64.so" || true
    fi
else
    echo "BLOCKED ios-arm64: iOS target needs macOS + Xcode linker" >&2
    blocker_set "ios-arm64" "iOS target needs macOS + Xcode linker; this host is $(uname -s)"
fi

# ---------------------------------------------------------------------------
# Manifest (includes all five targets; blocked entries carry their error)
# ---------------------------------------------------------------------------
node "$MANIFEST"

# Show the final status compactly.
node -e '
const m = JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8"));
for (const [key, value] of Object.entries(m.artifacts)) {
    console.log(`${key}: ${value.status}${value.error ? ` (${value.error})` : ""}`);
}
' "$ROOT/native/RELEASE.json"
