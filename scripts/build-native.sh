#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PACKS="$ROOT/native/tt-shim/packs"
OUT="$ROOT/dist/tt-shim-macos-arm64.dylib"

if [ "$(uname -s)" != "Darwin" ] || [ "$(uname -m)" != "arm64" ]; then
    echo "The native TinyTranslate helper currently builds for macOS arm64 only." >&2
    exit 1
fi

mkdir -p "$PACKS" "$ROOT/dist"
cd "$PACKS"
while read -r hash name; do
    [ -f "$name" ] || curl -fsSL "https://raw.githubusercontent.com/dkaraush/tinytranslate/main/models/$name" -o "$name"
done < "$ROOT/native/tt-shim/packs.sha256"
shasum -a 256 -c "$ROOT/native/tt-shim/packs.sha256"

cargo build --release --manifest-path "$ROOT/native/tt-shim/Cargo.toml"
cp "$ROOT/native/tt-shim/target/release/libllmtranslate_tt_shim.dylib" "$OUT"
node "$ROOT/scripts/write-native-release.mjs"
echo "Built $OUT"
