# Small slang-aware translation: feasibility for this plugin

*Research note; sources checked 2026-12-30 WIB.*

**Question.** Can TinyTranslate's approach become a ~45–100 MB, multilingual, slang-aware translation model that ships inside the Discord plugin, or is a larger model unavoidable?

**Bottom line.** Not with the artifacts published today. TinyTranslate's architecture is a credible base and its formal Indonesian→English quality is close to much larger models, but no training or fine-tuning code, full-precision weights, or data recipe exists. For this plugin, ship the existing TinyTranslate plus a larger deterministic slang/terminology layer and routing. A learned Indonesian→English slang model is a separate, data-heavy prototype: fine-tune OPUS-MT `id→en` (~71 MiB int8) and gate it on consented, held-out real Discord messages. Do not retrain an 82-language model or train a TinyTranslate clone for this request.

## What TinyTranslate actually publishes

- Repo [`dkaraush/tinytranslate`](https://github.com/dkaraush/tinytranslate) at commit [`7a5531ca`](https://github.com/dkaraush/tinytranslate/tree/7a5531ca12c0712394664dd7dc9f94d888c9a6c5), v0.2.0, Apache-2.0 (including model files): inference in Rust, a WASM demo, and 247 `.ttpack.gz` packs plus `models.json` under `models/`. Four commits, no releases or tags; the open issues are inference/web bugs. There is no training script, dataset pipeline, or FP32 checkpoint. A Hugging Face search for `tinytranslate` returned no derivative or fine-tune.
- One `id→en` direction is the shared core (24.24 MiB) plus `id` (3.22), `id_in` (6.68), `en` (3.22), `en_out` (7.13) = **44.49 MiB**, reported as 44.55 MiB. Each extra language costs ~10 MiB. Raw pack bytes for that direction total 52.98 MB, implying roughly 80–100M parameters (arithmetic estimate; the count is not published).
- The [model source](https://github.com/dkaraush/tinytranslate/blob/7a5531ca12c0712394664dd7dc9f94d888c9a6c5/src/model.rs) describes a 14-layer encoder / 8-layer decoder: shared core layers, private language layers, per-language DepthLoRA (`r=32`) and RMSNorm overrides, Q4 weights, SentencePiece. [`TranslateOptions`](https://github.com/dkaraush/tinytranslate/blob/7a5531ca12c0712394664dd7dc9f94d888c9a6c5/src/lib.rs) exposes beam, HTML, speaker/addressee gender and informal/formal bits — no message history and no glossary slot.
- The README attributes training to Hy-MT3, Qwen3.8, FineWeb/FineWeb2, HPLT, Wikipedia, Aya and OASST2, but gives no amounts, stages or method. The [benchmark](https://dkaraush.github.io/tinytranslate/benchmark.html) is self-run: 200 FLORES-200 sentences per direction, COMET-22 ×100, WMT24++ and a Gemma 4 judge. `id→en` COMET is **88.74**, against Apple Translate 89.07, Hy-MT3 1.8B 89.21, TranslateGemma 4B 89.36, Bergamot 87.28 and ML Kit 84.82; TinyTranslate averages 85.31 across 86 directions. FLORES/WMT measure formal text, so they say nothing about Discord slang. The six clean-up rules in [`src/local-slang.ts`](../src/local-slang.ts) exist because local tests mistranslated those phrases, and the [README](../README.md) records that the built-in informal bit regressed (`rugpull → rugbull`, `rame banget → super busty`).

## Training / fine-tuning reality

**Training code is not published**, and neither is anything needed to rebuild the weights. Using the existing model for fine-tuning would mean writing a PyTorch reference for its custom layers, SPM handling and Q4 packing, extracting weights from `.ttpack`, and building a quantisation-aware training loop. That is research work, not a configuration change. A similar model from scratch needs a reimplemented trainer, a parallel/synthetic corpus, a shared-core plus language-pack schedule, quantisation and an 86-direction evaluation. Rough estimate: multi-GPU, multi-week work; no public data volume or compute cost exists to copy. The per-language DepthLoRA design does make a future `id→en` slang adapter the natural upstream contribution — only if upstream releases training code and FP32 weights.

**The realistic learned route** is an off-the-shelf encoder–decoder with a working trainer:

| Model | Size (as published) | License | ID pair | Evidence / caveat |
|---|---|---|---|---|
| TinyTranslate | 44.55 MiB / direction | Apache-2.0 | both | Best ID quality at this size; no training code |
| OPUS-MT `id-en` int8 | 70.8 MiB `model.bin`; 74.5 MiB total | Apache-2.0 | id→en | [Tatoeba BLEU 47.7, chrF 0.647](https://huggingface.co/Helsinki-NLP/opus-mt-id-en); [CT2 int8](https://huggingface.co/sankity/opus-mt-id-en-ct2-int8); no slang benchmark |
| Mozilla Bergamot `id-en` | 17.1 MB model file (uncompressed); 21.37 MiB per-pair benchmark | MPL-2.0 | both | [FLORES200-plus COMET 0.8738](https://mozilla.github.io/translations/model-registry/); [pipeline published](https://github.com/mozilla/translations) |
| [NLLB-200 distilled 600M](https://huggingface.co/facebook/nllb-200-distilled-600M) | 2,346.5 MiB fp32 | CC-BY-NC-4.0 | 200 languages | Too large; non-commercial |
| [M2M100 418M](https://huggingface.co/facebook/m2m100_418M) | 1,846.1 MiB fp32 | MIT | 100 languages | Too large |
| [Hy-MT3 1.8B](https://huggingface.co/tencent/Hy-MT3-1.8B) | 3,416.3 MiB bf16; 1,285.97 MiB Q4_K_M in benchmark | Apache-2.0 | yes | Already rejected as too heavy |
| [TranslateGemma 4B](https://huggingface.co/google/translategemma-4b-it) | 8,239.4 MiB bf16; 2,374.56 MiB Q4_K_M in benchmark | Gemma | yes | Too heavy |
| [Qwen3-0.6B](https://huggingface.co/Qwen/Qwen3-0.6B) | 1,433.7 MiB bf16; [378.3 MiB Q4_K_M GGUF](https://huggingface.co/unsloth/Qwen3-0.6B-GGUF) | Apache-2.0 | general LLM | Even Q4 is ~3.8× the 100 MiB ceiling; no Indonesian slang evidence |
| [LFM2-350M-ENJP-MT-GGUF](https://huggingface.co/LiquidAI/LFM2-350M-ENJP-MT-GGUF) | 218.7 MiB Q4_K_M | other | en–ja only | Translation-specialised 350M still >200 MiB |

OPUS-MT is the cleanest fine-tune target: Marian with 6+6 layers, `d_model` 512, 54,796 vocabulary; stock `transformers` training; int8 export at 71 MiB. It is sentence-level, with no history/glossary controls. Bergamot is smaller and has Mozilla's published training pipeline, but 17M parameters and a heavier custom runtime make it a weaker quality bet. Adding either runtime to the current no-dependency Rust helper is real work: size above counts only the model, not CTranslate2/ONNX/Bergamot libraries.

## Data needed

No public Indonesian Discord/crypto parallel corpus surfaced in a targeted Hugging Face search; the six in-repo rules are currently the only domain data. Suggested first target (not a validated requirement): **300–500 held-out real messages** and **500–2,000 real training pairs**, plus **10k–50k synthetic pairs**.

- **Real pairs, with consent:** opt-in messages from the operator's servers, anonymised, with fluent Indonesian–English references. Split by server/time, not random message, to avoid leakage. This is the only source of true vocabulary, spelling and register.
- **Synthetic augmentation:** use open-weight Apache-2.0 models (e.g. [Hy-MT3-1.8B](https://huggingface.co/tencent/Hy-MT3-1.8B), [Qwen3.8-27B](https://huggingface.co/Qwen/Qwen3.8-27B)) to generate colloquial paraphrases, translations and back-translations (`en → slang id → en`) from real seeds. Filter with round-trip COMET, term-preservation and number/name checks. Keep synthetic data out of evaluation.
- **Glossary / terminology:** 200–500 `id↔en` entries for crypto and Discord terms (`mint`, `rug`, `airdrop`, `gas`, `cuan`, `boncos`), including terms that should stay English. Normalise source slang to standard Indonesian, then preserve or enforce terms. The [MIT-licensed 520-entry Indonesian slang lexicon](https://huggingface.co/datasets/LorthGyu/indonesian-slang-lexicon) is a seed, not ground truth.
- **General data to limit forgetting:** [OPUS](https://opus.nlpl.eu/) (licences vary per corpus; [OPUS-100](https://huggingface.co/datasets/Helsinki-NLP/opus-100) is marked unknown), with [FineWeb2](https://huggingface.co/datasets/HuggingFaceFW/fineweb-2) (ODC-By) and [HPLT 2.0](https://huggingface.co/datasets/HPLT/HPLT2.0_cleaned) (CC0) for synthetic generation, and [Aya](https://huggingface.co/datasets/CohereForAI/aya_dataset)/[OASST2](https://huggingface.co/datasets/OpenAssistant/oasst2) (Apache-2.0) for casual style. [MultiLexNorm](https://huggingface.co/datasets/SEACrowd/multilexnorm) is CC-BY-NC-SA-4.0: research/eval only, not weights you ship.
- **Held-out general regression:** [FLORES-200](https://huggingface.co/datasets/openlanguagedata/flores_plus) (CC-BY-SA-4.0) and [WMT24++](https://huggingface.co/datasets/google/wmt24pp) (Apache-2.0), never trained on. Measure term accuracy, adequacy/naturalness on real chat and general regression separately.

## Plan options

| Option | What it buys | Cost / size | When |
|---|---|---|---|
| **(a) TinyTranslate + phrase/glossary layer** | Fixes known terms and idioms; keeps 45 MiB, no new runtime | Data curation and tests only; negligible bytes | **Now** |
| **(b) Fine-tune OPUS-MT `id→en` on slang pairs** | Learns unseen slang and phrasing; 71 MiB int8 | Data labelling dominates; one 24 GB GPU in hours–days for 10k–100k pairs (estimate); new runtime; must beat TinyTranslate+glossary on held-out | Only if (a) measurements show remaining failures |
| **(b′) TinyTranslate slang adapter** | Fits design best: 44.5 MiB + small LoRA | Blocked: no training code or FP32 weights | Ask upstream; not near-term |
| **(c) Larger model / remote LLM** | Context, coreference, ambiguous/unseen slang, other languages | Hy-MT3 1.8B Q4_K_M is 1,286 MiB (1.35 GB); rejected. Remote path already supports recent context and custom prompts | When message needs history or quality beyond curated pairs |

A larger model is unavoidable for multi-message context (who "dia" refers to), broad low-resource slang, code-switched threads and instruction-style output. That is exactly where the existing remote provider path belongs. At 45–100 MB, the pair models are phrase-level translators, not conversational reasoners.

## Recommendation for this plugin

- **Ship now:** grow `LOCAL_SLANG_RULES` into a reviewed, data-driven ID→EN normalisation/glossary file, preserve placeholders/URLs/code, and add positive and negative tests. Keep TinyTranslate's informal bit off. This is the only change with negligible size and no new dependency.
- **Route deliberately:** send messages with unknown crypto/Discord terms or that need history to the configured remote LLM with the glossary and recent context; use local TinyTranslate for ordinary Indonesian chat. Other local pairs and outgoing translation get no ID slang help today.
- **Measure before building:** add a consented, held-out real-chat set and compare raw TinyTranslate, lexicon-normalised TinyTranslate and remote LLM (term accuracy plus bilingual human rating). The current four-case tests are regression checks, not evidence of slang coverage.
- **Prototype only behind a gate:** fine-tune `Helsinki-NLP/opus-mt-id-en`; quantise to int8; integrate only if it beats TinyTranslate+glossary on the held-out set enough to justify ~71 MiB plus a new runtime. Otherwise keep the local path small and leave slang to the remote fallback.
- **Do not** retrain an 82-language TinyTranslate-style model, treat the informal bit as slang support, or ship a ~380 MiB–1.3 GiB local LLM for this request.
