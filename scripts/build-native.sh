#!/usr/bin/env bash
# Build the TinyTranslate runtime shim for macOS (arm64 + x86_64), lipo them
# into dist/native/tt-shim-macos-universal.dylib, and regenerate
# native/RELEASE.json. The shim embeds no model packs; packs are downloaded by
# the JS plugin at runtime and uploaded through tt_put_*.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MANIFEST="$ROOT/native/cross/write-release.mjs"
OUT_DIR="$ROOT/dist/native"
TARGET_DIR="$ROOT/native/tt-shim/target"

if [ "$(uname -s)" != "Darwin" ]; then
    echo "build-native.sh needs macOS (lipo + Apple linker) to build the universal dylib." >&2
    exit 1
fi

for tool in cargo rustup lipo node; do
    if ! command -v "$tool" >/dev/null 2>&1; then
        echo "build-native.sh: missing required tool: $tool" >&2
        exit 1
    fi
done

mkdir -p "$OUT_DIR"

INSTALLED_TARGETS="$(rustup target list --installed)"
for target in aarch64-apple-darwin x86_64-apple-darwin; do
    if ! printf '%s\n' "$INSTALLED_TARGETS" | grep -qx "$target"; then
        echo "==> rustup target add $target"
        rustup target add "$target"
    fi
done

cd "$ROOT/native/tt-shim"
for target in aarch64-apple-darwin x86_64-apple-darwin; do
    echo "==> cargo build --release --locked --target $target"
    cargo build --release --locked --target "$target"
done

OUT="$OUT_DIR/tt-shim-macos-universal.dylib"
lipo -create \
    "$TARGET_DIR/aarch64-apple-darwin/release/libllmtranslate_tt_shim.dylib" \
    "$TARGET_DIR/x86_64-apple-darwin/release/libllmtranslate_tt_shim.dylib" \
    -output "$OUT"
echo "==> lipo -info"
lipo -info "$OUT"
file "$OUT"

node "$MANIFEST"
echo "Built $OUT"
