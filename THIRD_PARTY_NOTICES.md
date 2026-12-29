# Third-party notices

## Original LlmTranslate

This project is a rewrite of the Vencord userplugin `llmTranslate` by ishizora (GPL-3.0-or-later). Core helpers for language detection, prompts, entity masking, provider defaults, caching, gating, key rotation, and concurrency limiting are carried forward under the same license. See `LICENSE` and the copyright/SPDX headers in each source file.

## Sunbird `phoenix.d.ts`

`src/phoenix.d.ts` is copied from Sunbird's `crates/runtime/phoenix.d.ts` for TypeScript checking. Sunbird is licensed under the European Union Public Licence v1.2. The license text is in `licenses/Sunbird-EUPL-1.2.txt`.

Source: <https://github.com/sunbird-tools/sunbird>

## TinyTranslate

`native/tinytranslate` contains source from <https://github.com/dkaraush/tinytranslate> (v0.2.0, Apache-2.0; license copied to `native/tinytranslate/LICENSE`). Its `.ttpack.gz` model packs are downloaded at runtime by the plugin from TinyTranslate at pinned commit `7a5531ca12c0712394664dd7dc9f94d888c9a6c5`, size-checked against `src/local-packs.ts`, stored in the runtime cache, and loaded by the native helper. The pack files are not committed to this repository. The 82-language pack manifest is generated from TinyTranslate's public benchmark language list; TinyTranslate is an independent project, not affiliated with this plugin.

TinyTranslate is an independent early-development project, not affiliated with this plugin.
