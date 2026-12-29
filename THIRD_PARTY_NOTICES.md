# Third-party notices

## Original LlmTranslate

This project is a rewrite of the Vencord userplugin `llmTranslate` by ishizora (GPL-3.0-or-later). Core helpers for language detection, prompts, entity masking, provider defaults, caching, gating, key rotation, and concurrency limiting are carried forward under the same license. See `LICENSE` and the copyright/SPDX headers in each source file.

## Sunbird `phoenix.d.ts`

`src/phoenix.d.ts` is copied from Sunbird's `crates/runtime/phoenix.d.ts` for TypeScript checking. Sunbird is licensed under the European Union Public Licence v1.2. The license text is in `licenses/Sunbird-EUPL-1.2.txt`.

Source: <https://github.com/sunbird-tools/sunbird>

## TinyTranslate

`native/tinytranslate` contains source from <https://github.com/dkaraush/tinytranslate> (v0.2.0, Apache-2.0; license copied to `native/tinytranslate/LICENSE`). Its Indonesian–English `.ttpack.gz` model packs are downloaded by `scripts/build-native.sh` from the upstream `models/` directory, verified against `native/tt-shim/packs.sha256`, and embedded compressed in the macOS arm64 helper. The pack files themselves are not committed to this repository.

TinyTranslate is an independent early-development project, not affiliated with this plugin.
