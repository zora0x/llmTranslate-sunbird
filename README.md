# LLM Translate for Sunbird (Discord Phoenix)

LLM-powered message translation for [Sunbird](https://github.com/sunbird-tools/sunbird), the client mod for Discord Phoenix, with an optional integrated on-device TinyTranslate path. TinyTranslate supports 82 languages; its language packs are downloaded on demand and managed inside the plugin. This is a rewrite of the Vencord userplugin `llmTranslate` by ishizora as a single Sunbird plugin.

The default pair is Indonesian → English for received messages. Any language the model understands can be used as source or target. Your own outgoing messages default to English → Indonesian, matching the original plugin; change **Outgoing target language** to `English` for Indonesian → English outgoing rewriting.

## Install

You need Sunbird running Discord Phoenix and its custom plugin support (the current Sunbird plugin API).

### Option A — direct URL

1. Open **Settings → Sunbird → Plugins**.
2. Choose **+ URL** (called **Install from URL** in some builds).
3. Paste:

   ```
   https://raw.githubusercontent.com/zora0x/llmTranslate-sunbird/main/dist/llmTranslate.js
   ```
4. Review the requested permissions and enable **LLM Translate**.

The direct file URL installs immediately. Direct URL installs are **manual-update** plugins in Sunbird: install the same URL again later to replace the code. Your settings and translation cache are kept because the plugin name stays `llmTranslate`.

### Option B — repository (automatic update checks)

In **Settings → Sunbird → Plugins → Catalog**, choose **Add Repository** and enter:

```
zora0x/llmTranslate-sunbird
```

Sunbird reads `external.json` from the latest GitHub release. Install **LLM Translate** from the catalog. Plugins installed from a repository update from that repository in Sunbird's update flow; no manual reinstall is needed when a new release asset is published.

You can also add the main-branch index directly:

```
https://raw.githubusercontent.com/zora0x/llmTranslate-sunbird/main/dist/index.json
```

The repository route is the one to use if you want update notifications and in-place updates for other people.

### Option C — local file

Download `dist/llmTranslate.js` and use **+ File** in the Plugins page. Local files have no update tracking.

### Integrated TinyTranslate on all Sunbird platforms

No separate server, terminal setup, model download, or native install is needed. After installing the plugin, Sunbird shows its native-code permission prompt; choose **Allow Native Code**. Sunbird reloads the plugin. v1.3.0 splits the native runtime (~1.2–2.4 MB) from the TinyTranslate language packs: the runtime loads lazily on the first local use, and the plugin downloads only the packs needed for the resolved language pair. The **Local TinyTranslate** setting is on by default. No startup model download happens.

Runtime artifacts are published for every Sunbird platform:

| Platform | Architecture | Runtime file |
|---|---|---|
| macOS | universal (arm64 + x86_64) | `tt-shim-macos-universal.dylib` |
| Windows | x64 | `tt-shim-windows-x64.dll` |
| Linux | x64 (glibc 2.17 baseline) | `tt-shim-linux-x64.so` |
| Android | arm64-v8a | `tt-shim-android-arm64.so` |
| iOS | arm64 | `tt-shim-ios-arm64.so` (Mach-O dylib content) |

All five are cross-compiled and format-verified; only the macOS runtime is directly exercised by the test harness here. Sunbird's native loader decides whether it can load a downloaded library; if it cannot (wrong device ABI, mobile loader unavailable, declined permission), local translation falls back to the configured remote LLM. Other architectures (Windows ARM, Linux ARM, Android x86) also fall back remote in this release.

### Local language manager

Open **Settings → Sunbird → Plugins → LLM Translate → Manage local languages**, press **Local languages** in the quick panel, or run `/llmtranslate languages`. The page lists installed languages, the shared core, the active pair, and buttons to add any of TinyTranslate's 82 languages or remove installed ones. It uses only text and buttons, so it works in Sunbird's desktop and mobile page APIs.

- Shared `core.ttpack.gz`: 25,417,297 bytes (24.2 MiB), once.
- Each language installs three packs (shared + source encoder + target decoder), averaging ~17 MiB; Indonesian is 17.8 MiB, English 17.9 MiB.
- The default Indonesian → English pair therefore downloads core + both languages = 61,103,446 bytes (~58.3 MiB) and the runtime (~2.4 MB on macOS). Missing packs for a resolved source/target pair are also installed automatically on first use.
- Removing a language deletes its three packs; the shared core stays. Adds/removes are serialized and the manager reopens with the new state.
- Packs come from TinyTranslate at commit `7a5531ca12c0712394664dd7dc9f94d888c9a6c5`; the manifest pins filenames, URLs and exact byte sizes. No model pack is embedded in this repository or in the native runtime.

Local routing works for any resolved source→target pair among installed languages. `auto` source uses the plugin's existing lightweight detection (Indonesian, English, and the few languages its heuristic covers); for other languages set **Incoming source language** / **Outgoing source language** explicitly (for example `Japanese`) and the matching pack codes are installed on demand. Unresolved detections, missing/failed packs and declined native permission all stay on the remote LLM path.

The built-in slang clean-up is intentionally tiny and only applies to local Indonesian → English. It handles a handful of tested Discord/crypto idioms (`gas tipis-tipis`, `gas terus sampe moon`, `dah dulu … mau bobok`, `baru aja mint dapet rare`). TinyTranslate's informal control bit was tested and rejected: it caused `rugpull → rugbull` and `rame banget → super busty`. For whether a small slang-aware model can be trained or shipped, see [docs/slang-model-research.md](docs/slang-model-research.md).

**Updating:** v1.0.x users must remove and reinstall once because v1.1.0 added the `native` permission; settings are cleared by uninstall, while storage/cache remain. v1.1.0/v1.2.0 users can update in place; the runtime SHA-256 changed, so Sunbird shows **Let llmTranslate run new native code?** on the first local use — accept it. The first local translation then downloads the runtime/packs; retry if that first attempt fell back while the prompt was pending. Fresh installs just accept the initial permission prompt.

### Phone (Android and iOS)

Sunbird also supports custom JavaScript plugins on Android and iOS. On the phone, open **Settings → Sunbird → Plugins** and paste the direct URL `https://raw.githubusercontent.com/zora0x/llmTranslate-sunbird/main/dist/llmTranslate.js` into the install field. Android also documents installing custom plugins from a local file. This direct URL route is manual-update; reinstall the same URL for updates.

Phone differences in this plugin:

- Server/channel right-click menus are desktop UI. On a phone, tap the **LLM Translate** composer button and use the quick panel's current-channel and current-server buttons.
- The quick panel uses Sunbird's full-page `openPage` API on phones because floating panels are desktop-only.
- The composer button uses Sunbird's `res://ic_mana_panel_open` fallback icon on phones; desktop uses inline SVG.
- Remote translation, settings, automatic incoming translation, outgoing interception, preview dialog, cache and commands apply on phones. Local TinyTranslate runtimes are built for **Android arm64** and **iOS arm64**; other phone ABIs stay remote. Phones use the full-page local language manager (text + buttons). The phone runtimes are cross-compiled and format-verified but not live-tested here; if Sunbird's mobile native loader cannot load one, the plugin falls back to the configured remote LLM. iOS is governed by Sunbird's sideloaded IPA; Android by its Sunbird APK.

## Permissions

The bundle declares:

```
// @permissions gateway http discord native
```

- `gateway`: receive message events, guild channels, and message update/delete events.
- `http`: send translation, detection, and model-list requests to the LLM provider you configure.
- `discord`: intercept your own outgoing message POSTs for outgoing translation, and look up a channel's guild when `Only enabled scopes` is selected.
- `native`: load the plugin's pinned TinyTranslate runtime and cache language packs. Sunbird warns that native code can do anything Discord can; decline it to keep all translation remote.

Sunbird refuses an update that asks for more permissions than the installed copy until you reinstall the plugin.

## Configure

Open **Settings → Sunbird → Plugins → LLM Translate**. The generated settings page contains:

1. **Provider** — OpenAI, Groq, OpenRouter, Gemini, DeepSeek, or Custom.
2. **API key** — a masked Sunbird secret setting.
3. **Auto translation model**, **Manual translation model**, **Detection model** — leave blank for the provider defaults. A manual translate uses the manual model; automatic incoming translation uses the auto model.
4. **Incoming languages** — source defaults to `auto`, target defaults to `English`. The target is free text, so `Japanese`, `Javanese`, `Arabic`, `English`, or `en` all work.
5. **Outgoing languages** — source defaults to `auto`, target defaults to `Indonesian`, style defaults to `casual`.
6. **Auto-translate incoming** — master switch, default on. Per-server and per-channel opt-in is separate and defaults to off.
7. **Local TinyTranslate** — default on, lazy-loaded on first use. Uses any installed language pair that resolves from the source/target settings; missing packs download on demand. **Manage local languages** shows installed languages, sizes, the active pair, and add/remove buttons. A small built-in slang clean-up applies only to local Indonesian → English. Unresolved source detection, missing/failed packs and declined permission use the configured LLM provider. Works without an API key.
8. **Outgoing auto-translate** — default off.
9. **Preview**, **rate-limit budget**, **temperature**, and both system prompts.

After entering an API key, press **Test primary provider connection**. To find a model ID, press **Fetch available models**; the result opens in a page and is cached for 10 minutes.

### Built-in model defaults (checked 2026-12-28)

Leave the model fields blank to use these. Set the API key and **Provider** first; a model list fetched from the provider is the fastest way to confirm IDs for your account later.

| Provider | Auto model | Manual model | Detection model |
|---|---|---|---|
| Gemini | `gemini-3.5-flash-lite` | `gemini-3.8-flash` | `gemini-3.1-flash-lite` |
| Groq | `openai/gpt-oss-120b` | `openai/gpt-oss-120b` | `openai/gpt-oss-20b` |
| OpenAI | `gpt-6-luna` | `gpt-6.1-terra` | `gpt-6-luna` |
| OpenRouter | `openai/gpt-6-luna` | `openai/gpt-6.1-terra` | `openai/gpt-6-luna` |
| DeepSeek | `deepseek-flash` | `deepseek-v4-pro` | `deepseek-flash` |
| Custom | blank — enter your served model ID | blank | blank |

Earlier `1.0.0` builds used model defaults that have since been retired, deprecated, or moved behind enterprise plans (for example Gemini 2.5 Flash, Groq Llama 3.3, DeepSeek `deepseek-chat`, and OpenAI GPT-4.1). Those IDs can still be typed manually if your provider keeps them available, but rely on **Fetch available models** for current IDs.

### Free and accuracy-focused choices (checked 2026-12-28)

- **Best free starting point for Indonesian → English:** Gemini. Use `gemini-3.5-flash-lite` for automatic translation and `gemini-3.8-flash` for manual translation or hard messages. Both list a free tier on Google's pricing page. Free-tier prompts are used to improve Google's products, and actual rate limits are shown per project in AI Studio.
- **Free fallback / second key:** Groq's Free Plan lists `openai/gpt-oss-120b`, `openai/gpt-oss-20b`, and `qwen/qwen3.8-27b`. At the time of writing, `openai/gpt-oss-120b` is listed at 10 RPM, 100 RPD, 8K TPM, and 200K TPD. That is a useful fallback but tight for constant auto-translation.
- **Free experimentation:** OpenRouter models ending in `:free` can be selected by model ID. Current examples include `nvidia/nemotron-3-ultra-550b-a55b:free`, `z-ai/glm-5.3:free`, and `google/gemma-4-31b-it:free`. OpenRouter's documented free-model limits are 20 requests/minute, 50 requests/day for accounts with less than 10 credits purchased, and 1,000/day after 10 credits. Free-model availability changes frequently.
- **Highest free RPM:** Cloudflare Workers AI gives the Free plan 300 requests/minute for standard Text Generation models and 10,000 Neurons/day; paid-only models need Workers Paid and default to 20 RPM. Create an API token with Workers AI access and choose **Custom** with endpoint `https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai/v1/chat/completions`. Free-plan model IDs to test: `@cf/google/gemma-4-26b-a4b-it`, `@cf/aisingapore/gemma-sea-lion-v4-27b-it` (Southeast Asian languages), `@cf/zai-org/glm-4.7-flash`, and `@cf/openai/gpt-oss-120b`. The daily Neuron allocation, not RPM, is the real limit. If `Fetch models` does not work on this endpoint, type the model ID manually.
- **Paid but low-cost:** OpenAI `gpt-6-luna` (auto) / `gpt-6.1-terra` (manual); DeepSeek `deepseek-flash` / `deepseek-v4-pro`; OpenRouter's paid variants of the same models. These are choices for accuracy and capacity evaluation, not a guaranteed ranking.
- **Local/free:** Choose **Custom** and point at any OpenAI-compatible local server. No provider bill, but quality and speed depend on the local model and this Mac's 16 GB memory; a cloud Flash model is likely more accurate.

Not free API options, despite free consumer plans: Mistral's Free plan explicitly has no API usage (requests fail with HTTP 402 until paid credits are enabled), Cerebras only offers a 30-day $5 promotional credit after adding a payment method, and GitHub Models has been retired.

There is no provider-neutral accuracy score for Indonesian Discord slang. Test on 20–30 real messages from your server, compare the same prompt across two providers, then enable auto-translate broadly. Start with **Ambiguous incoming language = Classify** for better recall of short Indonesian slang, and leave **Send recent conversation context** off until you need pronouns resolved.

### Enable incoming auto-translation

For a server: right-click it → **Auto-Translate This Server (LLM)**.

For a channel: right-click it → **Auto-Translate This Channel (LLM)**.

Alternatively, press the translate button in the message box to open the **LLM Translate** quick panel. It shows the current incoming/outgoing status and has buttons for the current channel and server.

Channel overrides win over server overrides. Enabling a scope also translates messages already rendered on screen; the plugin calls the accessory's `update()` for them.

### Manual translation

Right-click a message → **Translate with LLM**. The result appears below the message with `Translated from …`.

**Clear LLM translation** hides the accessory. If the accessory shows an error, pressing **Translate with LLM** again retries it.

### Outgoing auto-translation

Turn on **Auto-translate outgoing messages**. When you send, the plugin catches the `POST /channels/<id>/messages` request, detects/translates the content, and either passes the original or replaces the request body before Phoenix sends it.

For long or ambiguous messages, the preview offers:

- **Send translation** — sends the translated text.
- **Edit (copy translation & cancel)** — copies the translation to the clipboard, cancels the original request, and remembers that exact text for 10 minutes. Paste it into the composer, edit, and send; the unchanged copy is not translated a second time.
- **Cancel send** — cancels the request.

Sunbird exposes no draft setter, so "Edit" is a copy-and-cancel flow rather than inserting the text back into Phoenix's composer.

If translation exceeds **Outgoing max wait**, the original message is sent. Phoenix itself holds an outgoing interceptor for at most 60 seconds.

### Provider fallback and key pool

Set **Fallback provider** and its key to retry a different provider after the primary key pool fails.

**Key pool (JSON, advanced)** is a JSON array. Each item becomes another round-robin account, with the primary account first:

```json
[
  {
    "id": "k2",
    "label": "Groq key 2",
    "provider": "auto",
    "endpoint": "",
    "apiKey": "gsk_...",
    "model": ""
  }
]
```

`provider` may be `auto`, `openai`, `groq`, `openrouter`, `gemini`, `deepseek`, or `custom`. `model` and `endpoint` may be blank for provider defaults. Keys in this JSON field are stored as plain text in Sunbird's plugin settings; delete an item to remove it.

### Commands

| Command | Action |
|---|---|
| `/llmtranslate panel` | Open quick controls |
| `/llmtranslate status` | Show providers, models, languages, cache and current-channel scope |
| `/llmtranslate test` | Run a primary-provider connection test |
| `/llmtranslate models` | Fetch and display the provider's model list |
| `/llmtranslate cache` | Clear translation, detection and model caches |

## What was ported

| Original Vencord feature | Sunbird version |
|---|---|
| Manual Translate context action and hover button | **Translate with LLM** message action; composer button opens quick controls |
| Optional per-server/channel incoming auto-translate | Right-click server/channel menus; storage-backed overrides; already-rendered messages refresh |
| Indonesian-source hints and universal target | Pure-TypeScript local heuristics retained; target is free text for any language; English skip gate only applies when incoming target is English |
| Outgoing rewrite with preview and max wait | `phoenix.discord.onRequest` interceptor; async preview via `ui.choose`; fail-open to original |
| OpenAI, Groq, OpenRouter, Gemini, DeepSeek, Custom | Same six providers, default endpoints/models, Gemini URL handling, model-list fetch, model-list page |
| Cross-provider fallback, same-provider fallback model | Ported |
| Round-robin key pool | Ported; configured through JSON setting |
| Entity masking, prompt fencing, output sanitising, secret redaction | Ported |
| Local language detection + optional remote Classify | Ported; English skip gate is target-aware |
| Caching by message, edit timestamp, target and style | Ported to `phoenix.storage`, debounced save, 14-day TTL, 2,000-entry cap |
| API-key / model / prompt settings | Sunbird generated settings page |
| Integrated TinyTranslate | Pack-manager runtime via `phoenix.native`; 82 language packs downloaded on demand; manager page + `/llmtranslate languages`; lazy, stream-loaded, remote fallback |

### Deliberate API adaptations

- **No React, CSS, DOM, `localStorage`, or `setTimeout`.** The UI uses `phoenix.ui` primitives; waits use `phoenix.sleep`.
- **No response headers.** Sunbird's plugin `fetch` exposes status/body, not headers. The original persisted `x-ratelimit-*` diagnostics and `Retry-After` parsing cannot work; a 429 gates that key for 20 seconds, and the incoming retry budget remains configurable.
- **Dismiss / Retry buttons.** `addMessageAccessory` renders text, not arbitrary interactive widgets. Use **Clear LLM translation** and **Translate with LLM** in the message menu.
- **No hover bar.** Sunbird's message action is available from the message menu. The message-box translate button opens the quick panel.
- **No prompt-reset button.** Sunbird's generated text settings are not writable by the plugin. Default prompts are in `src/settings.ts`, and `systemPrompt` / `sentSystemPrompt` remain editable.
- **`onRequest` holds the request, not the composer.** On cancel/edit, the original request is dropped; Edit copies the translation so it can be pasted back into the composer.
- **TinyTranslate has no prompt/context.** It runs only when both language codes resolve from settings (or the small auto-detect) and the packs are installed; otherwise the configured remote LLM handles it. Auto source detection is limited to Indonesian, English and the language names in the local heuristic; use an explicit source language for other pairs. TinyTranslate is early-development software; runtime binaries are version/SHA-pinned in `src/local-native-release.ts`, and pack URLs/sizes are pinned in `src/local-packs.ts`.

## Update support in Sunbird

Sunbird's own source (checked 2026-12-28) separates two cases:

1. **Repository plugins.** A plugin installed from a repository is recorded with that repository in `plugin-sources.json`. The update check fetches the repository index, compares the listed SHA-256/version with the installed copy, and applies changed plugins over-the-air. This is what Option B uses. Update a release by bumping `version`, building, and publishing `llmTranslate.js` + `external.json` release assets. Upload every `dist/native/*` runtime artifact to the same release as well; pack downloads come directly from pinned TinyTranslate URLs.
2. **Direct URL / file plugins.** Sunbird does not record a direct file URL as a self-update source. Reinstall the direct URL to update. It is a replacement of the same plugin name, so settings and storage remain.

The upstream code for this is in [`repos.rs`](https://github.com/sunbird-tools/sunbird/blob/main/crates/runtime/src/repos.rs) and [`update.rs`](https://github.com/sunbird-tools/sunbird/blob/main/crates/runtime/src/update.rs).

## Build and test

Requires Node.js 22+.

```sh
npm install
npm run check
```

- `npm run typecheck` checks against Sunbird's current `phoenix.d.ts`.
- `npm run build` produces `dist/llmTranslate.js`, `dist/index.json`, `dist/external.json`.
- `npm run native:build` builds the macOS universal runtime (arm64 + x86_64) at `dist/native/tt-shim-macos-universal.dylib`. `bash scripts/build-cross-native.sh` builds Windows x64, Linux x64, Android arm64 and iOS arm64 with `cargo-zigbuild`/Xcode/Android NDK. These write `native/RELEASE.json`.
- `node scripts/write-native-release.mjs` converts `native/RELEASE.json` into the `LOCAL_NATIVE_ARTIFACTS` map in `src/local-native-release.ts` using the current package version for release URLs.
- `node scripts/generate-pack-manifest.mjs` regenerates `src/local-packs.ts` from the pinned TinyTranslate commit and benchmark language names.
- `npm test` runs Node unit tests plus the actual bundled plugin inside **QuickJS** with an in-memory mock of Sunbird's `phoenix` API (settings, storage, fetch, UI registration, gateway hooks, Discord outgoing interceptor, and preview choices).

The native runtime was exercised with real TinyTranslate packs through the Sunbird callback ABI (pack upload by base64 chunks, status, activation, translation, language removal). The macOS helper's 94-check `native/cross/test_runtime.py` suite passed 5/5 runs, including the x86_64 slice under Rosetta. The JS unit tests cover lazy loading, arbitrary language-code routing, base64 chunking, and manager add/remove behavior. Windows/Linux/Android/iOS binaries are cross-compiled and format/export-checked, not executed here; live in-Discord verification still requires the respective host. The automated suite uses the documented plugin API and an in-memory mock host.

## Publishing an update

1. Bump `version` in `package.json`.
2. Run `npm run native:build`, `bash scripts/build-cross-native.sh`, `node scripts/write-native-release.mjs`, then `npm run check` and `npm run build`.
3. Commit `src`, `tests`, `native/tinytranslate`, `native/tt-shim` source, `native/cross` scripts/blockers, `native/RELEASE.json`, `scripts`, `docs`, `dist/llmTranslate.js`, `dist/index.json`, `dist/external.json`, `package.json`, and `package-lock.json`. Do not commit `dist/native`, `native/tt-shim/target`, packs or `native/tt-shim/packs`.
4. Create/publish a GitHub release tagged for the new version and upload `dist/llmTranslate.js`, `dist/external.json`, `dist/index.json`, and all `dist/native/*` runtime artifacts as release assets.

Repository users get the new release on the next update check; direct URL users reinstall the raw main URL.

## License and credits

GPL-3.0-or-later. Original Vencord plugin copyright ishizora. Sunbird port and adapter code copyright 2026 zora0x.

Sunbird's `phoenix.d.ts` (included for type checking) is EUPL-1.2; its license text is in `licenses/Sunbird-EUPL-1.2.txt`. See `THIRD_PARTY_NOTICES.md`.

TinyTranslate source is vendored under `native/tinytranslate` under Apache-2.0. Language packs are fetched at runtime by the plugin from the pinned upstream TinyTranslate commit, size-checked against `src/local-packs.ts`, uploaded to the runtime's cache and loaded there; no packs are committed or embedded in the runtime. See `THIRD_PARTY_NOTICES.md`.
