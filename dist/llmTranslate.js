// @description LLM message translation for Discord Phoenix: OpenAI-compatible providers, incoming and outgoing translation, Indonesian ↔ English and any other language.
// @version 1.3.0
// @author ishizora (original Vencord plugin); zora0x (Sunbird port)
// @permissions gateway http discord native
"use strict";
(() => {
  // src/core/detection.ts
  var commonWordSets = {
    english: /* @__PURE__ */ new Set([
      "a",
      "about",
      "actually",
      "all",
      "am",
      "an",
      "and",
      "are",
      "as",
      "at",
      "be",
      "been",
      "but",
      "by",
      "can",
      "did",
      "do",
      "for",
      "from",
      "get",
      "go",
      "going",
      "good",
      "got",
      "had",
      "has",
      "have",
      "he",
      "hello",
      "hey",
      "hi",
      "how",
      "i",
      "if",
      "i'm",
      "in",
      "is",
      "it",
      "its",
      "just",
      "know",
      "like",
      "lol",
      "lmao",
      "me",
      "my",
      "need",
      "not",
      "of",
      "ok",
      "okay",
      "on",
      "or",
      "please",
      "really",
      "right",
      "she",
      "so",
      "that",
      "the",
      "their",
      "them",
      "there",
      "they",
      "this",
      "to",
      "too",
      "u",
      "ur",
      "was",
      "we",
      "well",
      "what",
      "when",
      "where",
      "who",
      "why",
      "will",
      "with",
      "would",
      "yeah",
      "yes",
      "yo",
      "you",
      "your"
    ]),
    indonesian: /* @__PURE__ */ new Set([
      "aja",
      "aku",
      "anj",
      "anjir",
      "apa",
      "bang",
      "banget",
      "bentar",
      "biar",
      "bisa",
      "bjir",
      "buat",
      "cuy",
      "dah",
      "dan",
      "dong",
      "ga",
      "gak",
      "gas",
      "gw",
      "gue",
      "gimana",
      "ini",
      "itu",
      "jadi",
      "jangan",
      "jir",
      "kalo",
      "kamu",
      "kan",
      "karena",
      "kayak",
      "kok",
      "lah",
      "lagi",
      "lu",
      "mana",
      "masih",
      "mau",
      "ngab",
      "ngga",
      "nih",
      "njir",
      "sama",
      "sih",
      "tau",
      "udah",
      "wkwk",
      "wkwkwk",
      "yang",
      // Common chat abbreviations / shortenings that rarely spell out in full but
      // are unmistakably Indonesian. Without these, texting-style lines like
      // "skrg jd lifestyle" look ambiguous and get skipped under the skip default.
      // (Standalone everyday words are left out on purpose so a lone "beli" stays
      // skipped rather than being padded into "I'm buying".)
      "skrg",
      "jd",
      "yg",
      "dgn",
      "udh",
      "blm",
      "sdh",
      "tdk",
      "gpp",
      "knp",
      "kenapa",
      "pdhl",
      "msh",
      "mlu",
      "mulu",
      "doang",
      "cmn",
      "cuma",
      "emg",
      "emang",
      "gtu",
      "gitu",
      "gini",
      "bgt",
      "bkn",
      "dpt",
      "hrs",
      "kpn",
      "krn",
      "utk",
      "tp",
      "jg",
      "sm",
      "gausah",
      "gabisa",
      "gamau",
      "gatau",
      "napa",
      "pake",
      "pakai"
    ]),
    spanish: /* @__PURE__ */ new Set([
      "de",
      "la",
      "que",
      "el",
      "en",
      "y",
      "a",
      "los",
      "del",
      "se",
      "las",
      "por",
      "un",
      "para",
      "con",
      "no",
      "una",
      "su",
      "al",
      "lo",
      "como",
      "más",
      "pero",
      "sus",
      "le",
      "ya",
      "o",
      "este",
      "sí",
      "porque",
      "esta",
      "hola",
      "gracias",
      "qué",
      "está",
      "estoy",
      "tengo",
      "quiero"
    ]),
    portuguese: /* @__PURE__ */ new Set([
      "de",
      "que",
      "o",
      "e",
      "do",
      "da",
      "em",
      "um",
      "para",
      "com",
      "não",
      "uma",
      "os",
      "no",
      "se",
      "na",
      "por",
      "mais",
      "as",
      "dos",
      "como",
      "mas",
      "foi",
      "ao",
      "ele",
      "das",
      "tem",
      "olá",
      "obrigado",
      "você"
    ]),
    french: /* @__PURE__ */ new Set([
      "de",
      "la",
      "le",
      "et",
      "les",
      "des",
      "en",
      "un",
      "une",
      "que",
      "pour",
      "dans",
      "pas",
      "plus",
      "au",
      "je",
      "tu",
      "il",
      "elle",
      "nous",
      "vous",
      "bonjour",
      "merci",
      "quoi",
      "est",
      "suis",
      "avec",
      "sur"
    ]),
    german: /* @__PURE__ */ new Set([
      "der",
      "die",
      "das",
      "und",
      "ist",
      "nicht",
      "ich",
      "du",
      "wir",
      "ihr",
      "sie",
      "mit",
      "für",
      "ein",
      "eine",
      "den",
      "dem",
      "von",
      "zu",
      "auf",
      "es",
      "wie",
      "hallo",
      "danke",
      "was",
      "bin",
      "bist"
    ]),
    turkish: /* @__PURE__ */ new Set([
      "ve",
      "bir",
      "bu",
      "çok",
      "için",
      "ile",
      "ama",
      "de",
      "da",
      "ben",
      "sen",
      "o",
      "biz",
      "siz",
      "merhaba",
      "teşekkürler",
      "neden",
      "nasıl",
      "gibi",
      "mı",
      "mi",
      "mu",
      "mü"
    ]),
    filipino: /* @__PURE__ */ new Set([
      "ang",
      "ng",
      "sa",
      "ako",
      "ikaw",
      "siya",
      "kami",
      "tayo",
      "kayo",
      "sila",
      "hindi",
      "oo",
      "salamat",
      "kumusta",
      "ano",
      "bakit",
      "lang",
      "naman",
      "pa",
      "na",
      "po",
      "ba"
    ]),
    italian: /* @__PURE__ */ new Set([
      "di",
      "che",
      "e",
      "il",
      "la",
      "un",
      "una",
      "per",
      "con",
      "non",
      "sono",
      "ciao",
      "grazie",
      "come",
      "sei",
      "sto",
      "ma",
      "più",
      "del",
      "della"
    ])
  };
  var languageDisplayNames = {
    indonesian: "Indonesian",
    spanish: "Spanish",
    portuguese: "Portuguese",
    french: "French",
    german: "German",
    turkish: "Turkish",
    filipino: "Filipino",
    italian: "Italian"
  };
  var strongEnglishMarkers = [
    /\b(i'm|you're|we're|they're|don't|can't|won't|didn't|isn't|that's|there's|what's)\b/g,
    /\b(thanks|thank you|please|probably|actually|literally|maybe|gonna|wanna)\b/g,
    // Internet chat slang/abbreviations a native English speaker uses inline. These
    // rarely hit the dictionary, so without them a slangy English line ("cooked asf",
    // "gonna get hacked fs") looks ambiguous and gets needlessly translated.
    /\b(fs|asf|ngl|fr|idk|imo|tbh|rn|bruh|bro|lol|lmao|lmfao|rofl|nvm|yeah|yep|nah|bet|istg|omg|wtf|smh|ikr|af|fyi)\b/g
  ];
  var strongIndonesianMarkers = [
    /\b(wkwk+|wk+|anj(?:ir)?|bjir|njir|ngab|cuy)\b/g,
    /\b(ga|gak|ngga|banget|bentar|udah|aja|nih|sih|lah|dong|kok|kalo|gimana)\b/g,
    /\b(aku|gue|gw|lu|kamu|yang|buat|bisa|jadi|masih|mau|karena)\b/g,
    // Standalone particles/slang the rows above miss, so short lines like
    // "free kah" or "masok?" read as Indonesian instead of "another language".
    /\b(kah|deh|bg|masok)\b/g
  ];
  var indonesianAffixes = [
    /(?:^|[^a-z])(ng[a-z]{2,}|ke[a-z]{2,}|se[a-z]{2,}|ber[a-z]{2,}|ter[a-z]{2,}|per[a-z]{2,})(?:$|[^a-z])/g,
    /[a-z]{3,}(?:nya|lah|kah|pun|dong|kok|in)(?:$|[^a-z])/g
  ];
  var NON_LATIN_RANGE = /[\u0400-\u04FF\u0370-\u03FF\u0590-\u08FF\u0900-\u0D7F\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/;
  function tokenizeWords(text) {
    return text.toLowerCase().match(/[a-z']+/g) ?? [];
  }
  function stripNoise(text) {
    return text.replace(/https?:\/\/\S+/g, " ").replace(/<a?:\w+:\d+>/g, " ").replace(/<@!?\d+>/g, " ").replace(/<#[0-9]+>/g, " ").replace(/```[\s\S]*?```/g, " ").replace(/`[^`]*`/g, " ").replace(/:[a-z0-9_+-]+:/gi, " ").replace(/[^\p{L}\p{N}\s'?!.,-]/gu, " ").replace(/\s+/g, " ").trim();
  }
  function hasTranslatableText(text) {
    return /\p{L}/u.test(text);
  }
  function getAsciiLetterRatio(text) {
    const letters = text.match(/[a-z]/gi) ?? [];
    const nonSpaceChars = text.replace(/\s+/g, "");
    if (!nonSpaceChars.length) return 0;
    return letters.length / nonSpaceChars.length;
  }
  function countRegexMatches(text, patterns) {
    let count = 0;
    for (const pattern of patterns) {
      const matches = text.match(pattern);
      if (matches) count += matches.length;
    }
    return count;
  }
  function countWordHits(tokens, dictionary) {
    let count = 0;
    for (const token of tokens) {
      if (dictionary.has(token)) count++;
    }
    return count;
  }
  var LAUGHTER_RE = /^(?:a*(?:ha|he|hi|hu|wk|kw|ww|hh|ah|eh){2,}a*|x+d+|l+o+l+|lm+f?a+o+|rofl)$/i;
  function isNoiseToken(token) {
    if (LAUGHTER_RE.test(token)) return true;
    const distinct = new Set(token).size;
    if (token.length >= 6 && distinct <= token.length / 2) return true;
    if (token.length >= 8 && distinct <= 4) return true;
    return false;
  }
  function detectLanguage(text) {
    const normalized = stripNoise(text).toLowerCase();
    if (!normalized) return { decision: "ambiguous", confidence: 0 };
    const tokens = tokenizeWords(normalized);
    const hasNonLatin = NON_LATIN_RANGE.test(normalized);
    if (!tokens.length) {
      if (hasNonLatin) return { decision: "non-english", confidence: 0.98 };
      return { decision: "ambiguous", confidence: 0 };
    }
    const englishHits = countWordHits(tokens, commonWordSets.english);
    const nonEnglishHits = Object.entries(commonWordSets).filter(([name]) => name !== "english").reduce((sum, [, words]) => sum + countWordHits(tokens, words), 0);
    const strongEnglishHits = countRegexMatches(normalized, strongEnglishMarkers);
    const strongIndonesianHits = countRegexMatches(normalized, strongIndonesianMarkers);
    const indonesianAffixHits = countRegexMatches(normalized, indonesianAffixes);
    const englishRatio = englishHits / tokens.length;
    const nonEnglishRatio = nonEnglishHits / tokens.length;
    const asciiRatio = getAsciiLetterRatio(normalized);
    const englishScore = englishHits * 1.2 + strongEnglishHits * 2.5 + asciiRatio * 1.5;
    const nonEnglishScore = nonEnglishHits * 1.2 + strongIndonesianHits * 2.6 + indonesianAffixHits * 1.2 + (hasNonLatin ? 5 : 0);
    const delta = englishScore - nonEnglishScore;
    if (hasNonLatin) {
      return { decision: "non-english", confidence: 0.98 };
    }
    if (tokens.every(isNoiseToken)) {
      return { decision: "english", confidence: 0.8 };
    }
    if (tokens.length <= 2) {
      if (strongIndonesianHits > 0 || nonEnglishHits >= 1) {
        return { decision: "non-english", confidence: 0.8 };
      }
      if (strongEnglishHits > 0 || englishHits >= 1 && nonEnglishHits === 0) {
        return { decision: "english", confidence: 0.72 };
      }
      return { decision: "ambiguous", confidence: 0.35 };
    }
    if (strongIndonesianHits >= 2 || nonEnglishHits >= 2 && nonEnglishRatio >= englishRatio + 0.1) {
      return { decision: "non-english", confidence: Math.min(0.98, 0.72 + nonEnglishRatio) };
    }
    if (strongEnglishHits >= 1 && englishHits >= 2 && nonEnglishHits === 0 && asciiRatio >= 0.6) {
      return { decision: "english", confidence: Math.min(0.98, 0.72 + englishRatio) };
    }
    if (asciiRatio < 0.45 && nonEnglishScore > 0) {
      return { decision: "non-english", confidence: 0.7 };
    }
    if (delta >= 2.2 && englishRatio >= 0.22) {
      return { decision: "english", confidence: Math.min(0.95, 0.58 + englishRatio) };
    }
    if (delta <= -1.8 && nonEnglishRatio >= 0.15) {
      return { decision: "non-english", confidence: Math.min(0.95, 0.58 + nonEnglishRatio) };
    }
    if (englishHits >= 3 && nonEnglishHits === 0 && asciiRatio >= 0.7) {
      return { decision: "english", confidence: 0.82 };
    }
    if (nonEnglishHits >= 3 && englishHits === 0) {
      return { decision: "non-english", confidence: 0.84 };
    }
    if (strongEnglishHits >= 1 && nonEnglishHits === 0 && strongIndonesianHits === 0 && indonesianAffixHits === 0 && asciiRatio >= 0.6) {
      return { decision: "english", confidence: 0.75 };
    }
    return { decision: "ambiguous", confidence: 0.45 + Math.min(0.2, Math.abs(delta) / 10) };
  }
  function guessLanguageName(text) {
    if (/[\u3040-\u30FF]/.test(text)) return "Japanese";
    if (/[\uAC00-\uD7AF]/.test(text)) return "Korean";
    if (/[\u4E00-\u9FFF]/.test(text)) return "Chinese";
    if (/[\u0400-\u04FF]/.test(text)) return "Russian";
    if (/[\u0600-\u06FF]/.test(text)) return "Arabic";
    if (/[\u0E00-\u0E7F]/.test(text)) return "Thai";
    const normalized = stripNoise(text).toLowerCase();
    const tokens = tokenizeWords(normalized);
    if (!tokens.length) return void 0;
    let best;
    let bestHits = 0;
    for (const [name, words] of Object.entries(commonWordSets)) {
      if (name === "english") continue;
      const hits = countWordHits(tokens, words);
      if (hits > bestHits) {
        bestHits = hits;
        best = name;
      }
    }
    if (best && bestHits > 0) return languageDisplayNames[best] ?? best;
    if (countRegexMatches(normalized, strongIndonesianMarkers) > 0 || countRegexMatches(normalized, indonesianAffixes) > 0) {
      return "Indonesian";
    }
    return void 0;
  }
  function isEffectivelySame(a, b) {
    const norm = (s) => stripNoise(s).toLowerCase().replace(/[\s.,!?]+$/g, "").trim();
    const na = norm(a);
    return na.length > 0 && na === norm(b);
  }

  // src/core/gating.ts
  function isExplicitlySet(map, id) {
    return !!id && Object.prototype.hasOwnProperty.call(map, id);
  }
  function isTranslationEnabled(enabledGuilds, enabledChannels, guildId, channelId) {
    if (channelId && isExplicitlySet(enabledChannels, channelId)) {
      return !!enabledChannels[channelId];
    }
    if (guildId && isExplicitlySet(enabledGuilds, guildId)) {
      return !!enabledGuilds[guildId];
    }
    return false;
  }
  function shouldPreviewOutgoing(opts) {
    if (opts.previewAmbiguous && opts.detectionDecision === "ambiguous") {
      return true;
    }
    if (opts.previewLong && opts.translatedLength >= opts.threshold) {
      return true;
    }
    return false;
  }

  // src/core/providers.ts
  var DEFAULT_ENDPOINTS = {
    openai: "https://api.openai.com/v1/chat/completions",
    groq: "https://api.groq.com/openai/v1/chat/completions",
    openrouter: "https://openrouter.ai/api/v1/chat/completions",
    gemini: "https://generativelanguage.googleapis.com/v1beta/models",
    deepseek: "https://api.deepseek.com/v1/chat/completions",
    custom: ""
  };
  var DEFAULT_MODELS = {
    openai: { auto: "gpt-6-luna", manual: "gpt-6.1-terra", detection: "gpt-6-luna" },
    groq: { auto: "openai/gpt-oss-120b", manual: "openai/gpt-oss-120b", detection: "openai/gpt-oss-20b" },
    openrouter: { auto: "openai/gpt-6-luna", manual: "openai/gpt-6.1-terra", detection: "openai/gpt-6-luna" },
    gemini: { auto: "gemini-3.5-flash-lite", manual: "gemini-3.8-flash", detection: "gemini-3.1-flash-lite" },
    deepseek: { auto: "deepseek-flash", manual: "deepseek-v4-pro", detection: "deepseek-flash" },
    custom: { auto: "", manual: "", detection: "" }
  };
  function inferProvider(apiKey, endpoint, explicitProvider) {
    if (explicitProvider && explicitProvider !== "auto" && explicitProvider !== "none") {
      return explicitProvider;
    }
    const normalizedKey = apiKey.trim();
    const normalizedEndpoint = endpoint.trim().toLowerCase();
    if (normalizedEndpoint.includes("api.deepseek.com")) return "deepseek";
    if (normalizedKey.startsWith("gsk_")) return "groq";
    if (normalizedKey.startsWith("sk-or-v1-")) return "openrouter";
    if (normalizedKey.startsWith("sk-") || normalizedKey.startsWith("sk-proj-")) return "openai";
    if (normalizedKey.startsWith("AIza")) return "gemini";
    if (normalizedEndpoint.includes("api.groq.com")) return "groq";
    if (normalizedEndpoint.includes("openrouter.ai")) return "openrouter";
    if (normalizedEndpoint.includes("generativelanguage.googleapis.com")) return "gemini";
    if (normalizedEndpoint.includes("api.openai.com")) return "openai";
    return null;
  }
  function getProviderDefault(provider, kind) {
    return DEFAULT_MODELS[provider][kind];
  }
  function getResolvedEndpoint(provider, endpoint, model, apiKey) {
    const trimmedEndpoint = endpoint.trim();
    if (provider === "gemini") {
      const isGeminiModelsEndpoint = trimmedEndpoint === DEFAULT_ENDPOINTS.gemini || trimmedEndpoint === `${DEFAULT_ENDPOINTS.gemini}/`;
      const isCustomGenerateEndpoint = trimmedEndpoint && /:generateContent(?:\?|$)/i.test(trimmedEndpoint);
      if (isCustomGenerateEndpoint) return trimmedEndpoint;
      const normalizedModel = model.trim().replace(/^models\//, "").replace(/:generateContent.*$/i, "");
      const encodedModel = encodeURIComponent(normalizedModel);
      const encodedKey = encodeURIComponent(apiKey);
      if (trimmedEndpoint && !isGeminiModelsEndpoint && !Object.values(DEFAULT_ENDPOINTS).includes(trimmedEndpoint)) {
        return `${trimmedEndpoint.replace(/\/+$/, "")}/models/${encodedModel}:generateContent?key=${encodedKey}`;
      }
      return `${DEFAULT_ENDPOINTS.gemini}/${encodedModel}:generateContent?key=${encodedKey}`;
    }
    return trimmedEndpoint || DEFAULT_ENDPOINTS[provider];
  }
  function getModelsEndpoint(provider, endpoint) {
    if (provider === "gemini") {
      return endpoint.trim() || `${DEFAULT_ENDPOINTS.gemini}/`;
    }
    const resolved = endpoint.trim() || DEFAULT_ENDPOINTS[provider];
    return resolved.replace(/\/chat\/completions\/?$/i, "/models");
  }
  function parseModelsResponse(provider, data) {
    let json;
    try {
      json = JSON.parse(data);
    } catch {
      return [];
    }
    if (provider === "gemini") {
      return (json.models ?? []).filter((model) => model?.name && (!model.supportedGenerationMethods || model.supportedGenerationMethods.includes("generateContent"))).map((model) => {
        const value = String(model.name).replace(/^models\//, "");
        return { label: model.displayName ? `${model.displayName} (${value})` : value, value };
      });
    }
    return (json.data ?? []).map((model) => String(model?.id ?? "")).filter(Boolean).map((value) => ({ label: value, value }));
  }
  function getAttemptModels(config, purpose, mode) {
    const models = [
      purpose === "detection" ? config.detectionModel : mode === "manual" ? config.manualModel || config.model : config.model,
      purpose === "detection" ? config.model : config.sameProviderFallbackModel
    ].filter(Boolean);
    return Array.from(new Set(models));
  }
  function parseResponseText(provider, data) {
    let json;
    try {
      json = JSON.parse(data);
    } catch {
      return {};
    }
    if (provider === "gemini") {
      const gemini = json;
      return {
        text: gemini.candidates?.[0]?.content?.parts?.map((part) => part?.text ?? "").join("").trim(),
        error: gemini.error?.message
      };
    }
    const chat = json;
    return {
      text: chat.choices?.[0]?.message?.content?.trim(),
      error: chat.error?.message
    };
  }
  var WRAPPING_QUOTES = [
    ['"', '"'],
    ["'", "'"],
    ["“", "”"],
    // “ ”
    ["‘", "’"],
    // ‘ ’
    ["«", "»"],
    // « »
    ["「", "」"],
    // 「 」
    ["『", "』"]
    // 『 』
  ];
  function sanitizeTranslationOutput(text) {
    let out = text.trim();
    out = out.replace(/\[\/?\s*(?:END\s+)?MESSAGE(?:\s+TO\s+TRANSLATE)?\s*\]/gi, "").trim();
    out = out.replace(/^(?:translation|translated|in [a-z]+|output|result)\s*:\s*/i, "").trim();
    for (const [open, close] of WRAPPING_QUOTES) {
      if (out.length > open.length + close.length && out.startsWith(open) && out.endsWith(close)) {
        const inner = out.slice(open.length, out.length - close.length);
        if (!inner.includes(open) && !inner.includes(close)) out = inner.trim();
        break;
      }
    }
    return out;
  }
  function friendlyTranslationError(raw) {
    const text = raw.trim();
    if (!text || /^translation failed\.?$/i.test(text)) return "Translation failed.";
    const lower = text.toLowerCase();
    const has = (re) => re.test(lower);
    if (has(/\b429\b|rate.?limit|too many requests|quota/)) return "Rate limited. Add another key to the pool or wait a moment, then retry.";
    if (has(/\b401\b|invalid.?api.?key|incorrect api key|api key not valid|unauthor|invalid_api_key|api_key_invalid/)) return "The API key was rejected. Check it in the plugin settings.";
    if (has(/\b403\b|forbidden|permission/)) return "The provider refused this request. Check the key's access to this model.";
    if (has(/\b404\b|not found|no such model|does not exist|decommission|deprecat|unsupported model/)) return "That model is not available. Pick a different model in settings.";
    if (has(/\b5\d\d\b|server error|internal error|bad gateway|service unavailable|overloaded/)) return "The provider had a server error. Try again in a moment.";
    if (has(/time.?out|timed out|aborted/)) return "The request timed out. Check your connection and retry.";
    if (has(/failed to reach|network|fetch failed|enotfound|econnrefused|getaddrinfo/)) return "Could not reach the provider. Check your connection or endpoint.";
    if (has(/no .*provider|add an api key|not configured/)) return "No provider is set up. Add an API key in the plugin settings.";
    if (has(/empty translation/)) return "The provider returned an empty response. Try again or switch models.";
    return `Translation failed: ${text.length > 160 ? `${text.slice(0, 160)}...` : text}`;
  }
  function modelRejectsTemperature(model) {
    const leaf = model.trim().toLowerCase().split("/").pop() ?? "";
    return /^(o\d|gpt-5|gpt-6|gpt-oss)/i.test(leaf);
  }
  function redactSecret(input, apiKey) {
    let out = input;
    if (apiKey && apiKey.trim()) {
      out = out.split(apiKey.trim()).join("***");
    }
    out = out.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer ***");
    out = out.replace(/([?&]key=)[^&\s"']+/gi, "$1***");
    return out;
  }

  // src/core/cache.ts
  var CACHE_MAX_ENTRIES = 2e3;
  var CACHE_TTL_MS = 1e3 * 60 * 60 * 24 * 14;
  function buildTranslationCacheKey(parts) {
    return [
      parts.kind,
      parts.target || "-",
      parts.kind === "sent" ? parts.style || "-" : "-",
      parts.id ?? "text",
      parts.editedTimestamp ?? "never",
      parts.content
    ].join(":");
  }
  function isExpired(timestamp, now, ttl = CACHE_TTL_MS) {
    return now - timestamp > ttl;
  }
  function pickKeysToTrim(entries, max = CACHE_MAX_ENTRIES) {
    if (entries.length <= max) return [];
    return entries.slice().sort((a, b) => a[1].timestamp - b[1].timestamp).slice(0, entries.length - max).map(([key]) => key);
  }

  // src/core/cooldown.ts
  function createCooldownGate() {
    const openAtByKey = /* @__PURE__ */ new Map();
    return {
      // Gate `key` until `untilMs` (epoch ms). Keeps the later of any existing gate.
      set(key, untilMs) {
        if (untilMs > (openAtByKey.get(key) ?? 0)) openAtByKey.set(key, untilMs);
      },
      // Epoch ms when `key` reopens, or 0 if it was never gated.
      openAt(key) {
        return openAtByKey.get(key) ?? 0;
      }
    };
  }

  // src/core/entities.ts
  var OPEN = "⟦";
  var CLOSE = "⟧";
  var ENTITY_PATTERNS = [
    /```[\s\S]*?```/g,
    // fenced code block
    /`[^`\n]+`/g,
    // inline code
    /https?:\/\/\S+/g,
    // URLs
    /<a?:\w+:\d+>/g,
    // custom emoji
    /<@[!&]?\d+>/g,
    // user / role mentions
    /<#\d+>/g,
    // channel mentions
    /<t:\d+(?::[tTdDfFR])?>/g,
    // unix timestamps
    /:[a-zA-Z0-9_]+:/g
    // :shortcode: emoji
  ];
  var PLACEHOLDER_NOTE = `Some tokens are wrapped like ${OPEN}0${CLOSE}, ${OPEN}1${CLOSE} and so on. Keep every such token exactly as-is, untranslated, in a sensible position.`;
  function placeholder(index) {
    return `${OPEN}${index}${CLOSE}`;
  }
  function maskEntities(text) {
    const tokens = [];
    let masked = text;
    for (const pattern of ENTITY_PATTERNS) {
      masked = masked.replace(pattern, (match) => {
        const index = tokens.length;
        tokens.push(match);
        return placeholder(index);
      });
    }
    return { masked, tokens };
  }
  function restoreEntities(text, tokens) {
    if (!tokens.length) return text;
    return text.replace(
      new RegExp(`${OPEN}\\s*(\\d+)\\s*${CLOSE}`, "g"),
      (whole, digits) => {
        const index = Number(digits);
        return index >= 0 && index < tokens.length ? tokens[index] : whole;
      }
    );
  }

  // src/core/limiter.ts
  function createLimiter(maxConcurrent) {
    let active = 0;
    const queue = [];
    const next = () => {
      if (active >= maxConcurrent || queue.length === 0) return;
      active++;
      queue.shift()();
    };
    return function run(task) {
      return new Promise((resolve, reject) => {
        queue.push(() => {
          task().then(resolve, reject).finally(() => {
            active--;
            next();
          });
        });
        next();
      });
    };
  }

  // src/core/pool.ts
  function rotate(items, start) {
    if (items.length <= 1) return items.slice();
    const s = (start % items.length + items.length) % items.length;
    return [...items.slice(s), ...items.slice(0, s)];
  }

  // src/core/prompts.ts
  var STYLE_DIRECTIVES = {
    casual: "relaxed and conversational, like a normal Discord message",
    slangy: "very informal, heavy on internet slang and abbreviations, like a young native chatter",
    neutral: "clear, plain, and neutral",
    formal: "polite and properly formal"
  };
  var MSG_OPEN = "[MESSAGE TO TRANSLATE]";
  var MSG_CLOSE = "[END MESSAGE]";
  function truncate(text, max) {
    const t = text.replace(/\s+/g, " ").trim();
    return t.length > max ? `${t.slice(0, max)}...` : t;
  }
  function buildUserContent(parts) {
    const lines = [`Target language: ${parts.target}`];
    if (parts.source && parts.source !== "auto") {
      lines.push(`Source language: ${parts.source}`);
    }
    const context = [];
    if (parts.referencedText) {
      context.push(`(replied to) ${truncate(parts.referencedText, 160)}`);
    }
    if (parts.recentConversation) {
      context.push(parts.recentConversation);
    }
    if (context.length) {
      lines.push("Reference only. NEVER translate, repeat, mention, continue, or reply to these earlier messages:");
      lines.push(context.join("\n"));
    }
    if (parts.kind === "sent") {
      const styleText = parts.style ? STYLE_DIRECTIVES[parts.style] ?? parts.style : "";
      lines.push(`Translate ONLY the single message between ${MSG_OPEN} and ${MSG_CLOSE} into ${parts.target} as the user's own words${styleText ? `, in a ${styleText} style` : ""}. Do NOT answer, react to, or expand it. Output just that translation, nothing else.`);
    } else {
      lines.push(`Translate ONLY the single message between ${MSG_OPEN} and ${MSG_CLOSE} into ${parts.target}. Output just that one translation, nothing else: never translate, repeat, or continue any reference line above; if it is a question, request, or command, translate it as one and never answer, advise, or reply; keep unfamiliar slang, abbreviations, or names as written; do not add words that are not in it.`);
    }
    lines.push(MSG_OPEN);
    lines.push(parts.message);
    lines.push(MSG_CLOSE);
    return lines.join("\n");
  }

  // src/local-native-release.ts
  var LOCAL_NATIVE_ARTIFACTS = {
    "macos": {
      "url": "https://github.com/zora0x/llmTranslate-sunbird/releases/download/v1.3.0/tt-shim-macos-universal.dylib",
      "sha256": "27bbdc41ee5c2ed241cb9afebf07a03886a2ca6883a1d8ecfe87c664267f43da"
    },
    "windows": {
      "url": "https://github.com/zora0x/llmTranslate-sunbird/releases/download/v1.3.0/tt-shim-windows-x64.dll",
      "sha256": "73d876b715b8f819e77b4213fa84dcd291ba683c2aa06d64d59d71687580341c"
    },
    "linux": {
      "url": "https://github.com/zora0x/llmTranslate-sunbird/releases/download/v1.3.0/tt-shim-linux-x64.so",
      "sha256": "e67ef4db75b738830be3d1dc39cadd698c3c360a0f925dbd1a7e6d97cbaf74cf"
    },
    "android": {
      "url": "https://github.com/zora0x/llmTranslate-sunbird/releases/download/v1.3.0/tt-shim-android-arm64.so",
      "sha256": "40c0c35e60381aa303707814469948eaf0fd27cb14bb7b1ca5c8aebff85fec29"
    },
    "ios": {
      "url": "https://github.com/zora0x/llmTranslate-sunbird/releases/download/v1.3.0/tt-shim-ios-arm64.so",
      "sha256": "44ea5aedfb7053004efe4b778c908c96f15512689a1905508a3c081fde4b6faf"
    }
  };

  // src/local-packs.ts
  var TT_PACK_BASE_URL = "https://raw.githubusercontent.com/dkaraush/tinytranslate/7a5531ca12c0712394664dd7dc9f94d888c9a6c5/models/";
  var LOCAL_LANGUAGES = [
    {
      "code": "af",
      "name": "Afrikaans"
    },
    {
      "code": "am",
      "name": "አማርኛ (Amharic)"
    },
    {
      "code": "ar",
      "name": "العربية (Arabic)"
    },
    {
      "code": "as",
      "name": "অসমীয়া (Assamese)"
    },
    {
      "code": "az",
      "name": "Azərbaycan (Azerbaijani)"
    },
    {
      "code": "ba",
      "name": "Башҡортса (Bashkir)"
    },
    {
      "code": "be",
      "name": "Беларуская (Belarusian)"
    },
    {
      "code": "bg",
      "name": "Български (Bulgarian)"
    },
    {
      "code": "bn",
      "name": "বাংলা (Bengali)"
    },
    {
      "code": "bs",
      "name": "Bosanski (Bosnian)"
    },
    {
      "code": "ca",
      "name": "Català (Catalan)"
    },
    {
      "code": "cs",
      "name": "Čeština (Czech)"
    },
    {
      "code": "cy",
      "name": "Cymraeg (Welsh)"
    },
    {
      "code": "da",
      "name": "Dansk (Danish)"
    },
    {
      "code": "de",
      "name": "Deutsch (German)"
    },
    {
      "code": "el",
      "name": "Ελληνικά (Greek)"
    },
    {
      "code": "en",
      "name": "English"
    },
    {
      "code": "es",
      "name": "Español (Spanish)"
    },
    {
      "code": "et",
      "name": "Eesti (Estonian)"
    },
    {
      "code": "fa",
      "name": "فارسی (Persian)"
    },
    {
      "code": "fi",
      "name": "Suomi (Finnish)"
    },
    {
      "code": "fr",
      "name": "Français (French)"
    },
    {
      "code": "gl",
      "name": "Galego (Galician)"
    },
    {
      "code": "gu",
      "name": "ગુજરાતી (Gujarati)"
    },
    {
      "code": "he",
      "name": "עברית (Hebrew)"
    },
    {
      "code": "hi",
      "name": "हिन्दी (Hindi)"
    },
    {
      "code": "hr",
      "name": "Hrvatski (Croatian)"
    },
    {
      "code": "hu",
      "name": "Magyar (Hungarian)"
    },
    {
      "code": "hy",
      "name": "Հայերեն (Armenian)"
    },
    {
      "code": "id",
      "name": "Bahasa Indonesia"
    },
    {
      "code": "is",
      "name": "Íslenska (Icelandic)"
    },
    {
      "code": "it",
      "name": "Italiano (Italian)"
    },
    {
      "code": "ja",
      "name": "日本語 (Japanese)"
    },
    {
      "code": "jv",
      "name": "Basa Jawa (Javanese)"
    },
    {
      "code": "ka",
      "name": "ქართული (Georgian)"
    },
    {
      "code": "kk",
      "name": "Қазақша (Kazakh)"
    },
    {
      "code": "km",
      "name": "ខ្មែរ (Khmer)"
    },
    {
      "code": "kn",
      "name": "ಕನ್ನಡ (Kannada)"
    },
    {
      "code": "ko",
      "name": "한국어 (Korean)"
    },
    {
      "code": "ku",
      "name": "Kurdî (Kurdish)"
    },
    {
      "code": "ky",
      "name": "Кыргызча (Kyrgyz)"
    },
    {
      "code": "lo",
      "name": "ລາວ (Lao)"
    },
    {
      "code": "lt",
      "name": "Lietuvių (Lithuanian)"
    },
    {
      "code": "lv",
      "name": "Latviešu (Latvian)"
    },
    {
      "code": "mk",
      "name": "Македонски (Macedonian)"
    },
    {
      "code": "ml",
      "name": "മലയാളം (Malayalam)"
    },
    {
      "code": "mn",
      "name": "Монгол (Mongolian)"
    },
    {
      "code": "mr",
      "name": "मराठी (Marathi)"
    },
    {
      "code": "ms",
      "name": "Bahasa Melayu (Malay)"
    },
    {
      "code": "mt",
      "name": "Malti (Maltese)"
    },
    {
      "code": "my",
      "name": "မြန်မာ (Burmese)"
    },
    {
      "code": "ne",
      "name": "नेपाली (Nepali)"
    },
    {
      "code": "nl",
      "name": "Nederlands (Dutch)"
    },
    {
      "code": "no",
      "name": "Norsk (Norwegian)"
    },
    {
      "code": "or",
      "name": "ଓଡ଼ିଆ (Odia)"
    },
    {
      "code": "pa",
      "name": "ਪੰਜਾਬੀ (Punjabi)"
    },
    {
      "code": "pl",
      "name": "Polski (Polish)"
    },
    {
      "code": "ps",
      "name": "پښتو (Pashto)"
    },
    {
      "code": "pt",
      "name": "Português (Portuguese)"
    },
    {
      "code": "ro",
      "name": "Română (Romanian)"
    },
    {
      "code": "ru",
      "name": "Русский (Russian)"
    },
    {
      "code": "si",
      "name": "සිංහල (Sinhala)"
    },
    {
      "code": "sk",
      "name": "Slovenčina (Slovak)"
    },
    {
      "code": "sl",
      "name": "Slovenščina (Slovenian)"
    },
    {
      "code": "so",
      "name": "Soomaali (Somali)"
    },
    {
      "code": "sq",
      "name": "Shqip (Albanian)"
    },
    {
      "code": "sr",
      "name": "Српски (Serbian)"
    },
    {
      "code": "sv",
      "name": "Svenska (Swedish)"
    },
    {
      "code": "ta",
      "name": "தமிழ் (Tamil)"
    },
    {
      "code": "te",
      "name": "తెలుగు (Telugu)"
    },
    {
      "code": "tg",
      "name": "Тоҷикӣ (Tajik)"
    },
    {
      "code": "th",
      "name": "ไทย (Thai)"
    },
    {
      "code": "tk",
      "name": "Türkmençe (Turkmen)"
    },
    {
      "code": "tl",
      "name": "Tagalog (Filipino)"
    },
    {
      "code": "tr",
      "name": "Türkçe (Turkish)"
    },
    {
      "code": "tt",
      "name": "Татарча (Tatar)"
    },
    {
      "code": "uk",
      "name": "Українська (Ukrainian)"
    },
    {
      "code": "ur",
      "name": "اردو (Urdu)"
    },
    {
      "code": "uz",
      "name": "Oʼzbekcha (Uzbek)"
    },
    {
      "code": "vi",
      "name": "Tiếng Việt (Vietnamese)"
    },
    {
      "code": "yue",
      "name": "粵語 (Cantonese)"
    },
    {
      "code": "zh",
      "name": "中文 (Chinese)"
    }
  ];
  var TT_PACK_SIZES = {
    "af.ttpack.gz": 3378230,
    "af_in.ttpack.gz": 7003444,
    "af_out.ttpack.gz": 7457792,
    "am.ttpack.gz": 3388488,
    "am_in.ttpack.gz": 7004920,
    "am_out.ttpack.gz": 7455979,
    "ar.ttpack.gz": 3380796,
    "ar_in.ttpack.gz": 7006533,
    "ar_out.ttpack.gz": 7463199,
    "as.ttpack.gz": 3391238,
    "as_in.ttpack.gz": 6992767,
    "as_out.ttpack.gz": 7397627,
    "az.ttpack.gz": 3396273,
    "az_in.ttpack.gz": 7009167,
    "az_out.ttpack.gz": 7399683,
    "ba.ttpack.gz": 3404025,
    "ba_in.ttpack.gz": 6998651,
    "ba_out.ttpack.gz": 7395407,
    "be.ttpack.gz": 3406675,
    "be_in.ttpack.gz": 7012569,
    "be_out.ttpack.gz": 7441474,
    "bg.ttpack.gz": 3399875,
    "bg_in.ttpack.gz": 7016825,
    "bg_out.ttpack.gz": 7441896,
    "bn.ttpack.gz": 3404511,
    "bn_in.ttpack.gz": 7002511,
    "bn_out.ttpack.gz": 7400232,
    "bs.ttpack.gz": 3387367,
    "bs_in.ttpack.gz": 7009348,
    "bs_out.ttpack.gz": 7440872,
    "ca.ttpack.gz": 3379207,
    "ca_in.ttpack.gz": 7015160,
    "ca_out.ttpack.gz": 7456974,
    "core.ttpack.gz": 25417297,
    "cs.ttpack.gz": 3387294,
    "cs_in.ttpack.gz": 7015393,
    "cs_out.ttpack.gz": 7442849,
    "cy.ttpack.gz": 3378920,
    "cy_in.ttpack.gz": 6991859,
    "cy_out.ttpack.gz": 7419051,
    "da.ttpack.gz": 3382438,
    "da_in.ttpack.gz": 7010287,
    "da_out.ttpack.gz": 7458005,
    "de.ttpack.gz": 3385888,
    "de_in.ttpack.gz": 7011897,
    "de_out.ttpack.gz": 7467510,
    "el.ttpack.gz": 3399769,
    "el_in.ttpack.gz": 7019115,
    "el_out.ttpack.gz": 7450839,
    "en.ttpack.gz": 3379341,
    "en_in.ttpack.gz": 7045355,
    "en_out.ttpack.gz": 7479962,
    "es.ttpack.gz": 3374850,
    "es_in.ttpack.gz": 7002879,
    "es_out.ttpack.gz": 7457022,
    "et.ttpack.gz": 3384703,
    "et_in.ttpack.gz": 7004381,
    "et_out.ttpack.gz": 7453188,
    "fa.ttpack.gz": 3387800,
    "fa_in.ttpack.gz": 6999241,
    "fa_out.ttpack.gz": 7398815,
    "fi.ttpack.gz": 3385707,
    "fi_in.ttpack.gz": 7011030,
    "fi_out.ttpack.gz": 7457436,
    "fr.ttpack.gz": 3375121,
    "fr_in.ttpack.gz": 7010033,
    "fr_out.ttpack.gz": 7452482,
    "gl.ttpack.gz": 3377528,
    "gl_in.ttpack.gz": 7003343,
    "gl_out.ttpack.gz": 7451432,
    "gu.ttpack.gz": 3392050,
    "gu_in.ttpack.gz": 6988932,
    "gu_out.ttpack.gz": 7436269,
    "he.ttpack.gz": 3377565,
    "he_in.ttpack.gz": 7016354,
    "he_out.ttpack.gz": 7461136,
    "hi.ttpack.gz": 3403029,
    "hi_in.ttpack.gz": 7006245,
    "hi_out.ttpack.gz": 7438581,
    "hr.ttpack.gz": 3382127,
    "hr_in.ttpack.gz": 7006960,
    "hr_out.ttpack.gz": 7440552,
    "hu.ttpack.gz": 3393430,
    "hu_in.ttpack.gz": 7015104,
    "hu_out.ttpack.gz": 7460499,
    "hy.ttpack.gz": 3405815,
    "hy_in.ttpack.gz": 6992563,
    "hy_out.ttpack.gz": 7440826,
    "id.ttpack.gz": 3374128,
    "id_in.ttpack.gz": 7006154,
    "id_out.ttpack.gz": 7401209,
    "is.ttpack.gz": 3386910,
    "is_in.ttpack.gz": 7007167,
    "is_out.ttpack.gz": 7455732,
    "it.ttpack.gz": 3382260,
    "it_in.ttpack.gz": 7019381,
    "it_out.ttpack.gz": 7459229,
    "ja.ttpack.gz": 3390188,
    "ja_in.ttpack.gz": 7017503,
    "ja_out.ttpack.gz": 7403329,
    "jv.ttpack.gz": 3369059,
    "jv_in.ttpack.gz": 6999443,
    "jv_out.ttpack.gz": 7398668,
    "ka.ttpack.gz": 3402812,
    "ka_in.ttpack.gz": 6993384,
    "ka_out.ttpack.gz": 7437504,
    "kk.ttpack.gz": 3404135,
    "kk_in.ttpack.gz": 7006090,
    "kk_out.ttpack.gz": 7400285,
    "km.ttpack.gz": 3419899,
    "km_in.ttpack.gz": 7005980,
    "km_out.ttpack.gz": 7436735,
    "kn.ttpack.gz": 3396591,
    "kn_in.ttpack.gz": 6993443,
    "kn_out.ttpack.gz": 7398539,
    "ko.ttpack.gz": 3385690,
    "ko_in.ttpack.gz": 6992363,
    "ko_out.ttpack.gz": 7397950,
    "ku.ttpack.gz": 3394550,
    "ku_in.ttpack.gz": 6996873,
    "ku_out.ttpack.gz": 7399638,
    "ky.ttpack.gz": 3408270,
    "ky_in.ttpack.gz": 7010168,
    "ky_out.ttpack.gz": 7398709,
    "lo.ttpack.gz": 3415249,
    "lo_in.ttpack.gz": 6996360,
    "lo_out.ttpack.gz": 7429619,
    "lt.ttpack.gz": 3385021,
    "lt_in.ttpack.gz": 7009186,
    "lt_out.ttpack.gz": 7440323,
    "lv.ttpack.gz": 3386453,
    "lv_in.ttpack.gz": 6991830,
    "lv_out.ttpack.gz": 7439114,
    "mk.ttpack.gz": 3401900,
    "mk_in.ttpack.gz": 7001455,
    "mk_out.ttpack.gz": 7437898,
    "ml.ttpack.gz": 3395453,
    "ml_in.ttpack.gz": 6999399,
    "ml_out.ttpack.gz": 7398829,
    "mn.ttpack.gz": 3391663,
    "mn_in.ttpack.gz": 6980201,
    "mn_out.ttpack.gz": 7438093,
    "mr.ttpack.gz": 3401585,
    "mr_in.ttpack.gz": 6991631,
    "mr_out.ttpack.gz": 7438991,
    "ms.ttpack.gz": 3374283,
    "ms_in.ttpack.gz": 7012281,
    "ms_out.ttpack.gz": 7399537,
    "mt.ttpack.gz": 3383308,
    "mt_in.ttpack.gz": 7009613,
    "mt_out.ttpack.gz": 7460085,
    "my.ttpack.gz": 3334082,
    "my_in.ttpack.gz": 7013414,
    "my_out.ttpack.gz": 7442684,
    "ne.ttpack.gz": 3403907,
    "ne_in.ttpack.gz": 6997796,
    "ne_out.ttpack.gz": 7435864,
    "nl.ttpack.gz": 3381864,
    "nl_in.ttpack.gz": 7014683,
    "nl_out.ttpack.gz": 7460399,
    "no.ttpack.gz": 3380034,
    "no_in.ttpack.gz": 7010545,
    "no_out.ttpack.gz": 7458621,
    "or.ttpack.gz": 3410192,
    "or_in.ttpack.gz": 6990995,
    "or_out.ttpack.gz": 7396038,
    "pa.ttpack.gz": 3388779,
    "pa_in.ttpack.gz": 6986550,
    "pa_out.ttpack.gz": 7437529,
    "pl.ttpack.gz": 3386460,
    "pl_in.ttpack.gz": 7015779,
    "pl_out.ttpack.gz": 7443220,
    "ps.ttpack.gz": 3389734,
    "ps_in.ttpack.gz": 7001597,
    "ps_out.ttpack.gz": 7436460,
    "pt.ttpack.gz": 3380506,
    "pt_in.ttpack.gz": 7018898,
    "pt_out.ttpack.gz": 7459707,
    "ro.ttpack.gz": 3383101,
    "ro_in.ttpack.gz": 7017321,
    "ro_out.ttpack.gz": 7449489,
    "ru.ttpack.gz": 3397292,
    "ru_in.ttpack.gz": 7020295,
    "ru_out.ttpack.gz": 7472329,
    "si.ttpack.gz": 3400159,
    "si_in.ttpack.gz": 6970604,
    "si_out.ttpack.gz": 7396488,
    "sk.ttpack.gz": 3385979,
    "sk_in.ttpack.gz": 7013771,
    "sk_out.ttpack.gz": 7441522,
    "sl.ttpack.gz": 3380524,
    "sl_in.ttpack.gz": 7000951,
    "sl_out.ttpack.gz": 7438624,
    "so.ttpack.gz": 3379146,
    "so_in.ttpack.gz": 6988760,
    "so_out.ttpack.gz": 7456041,
    "sq.ttpack.gz": 3382852,
    "sq_in.ttpack.gz": 7005426,
    "sq_out.ttpack.gz": 7435064,
    "sr.ttpack.gz": 3392950,
    "sr_in.ttpack.gz": 7018944,
    "sr_out.ttpack.gz": 7453140,
    "sv.ttpack.gz": 3386586,
    "sv_in.ttpack.gz": 7013392,
    "sv_out.ttpack.gz": 7459740,
    "ta.ttpack.gz": 3396960,
    "ta_in.ttpack.gz": 6996051,
    "ta_out.ttpack.gz": 7401013,
    "te.ttpack.gz": 3405337,
    "te_in.ttpack.gz": 6998664,
    "te_out.ttpack.gz": 7398404,
    "tg.ttpack.gz": 3395179,
    "tg_in.ttpack.gz": 7012117,
    "tg_out.ttpack.gz": 7401382,
    "th.ttpack.gz": 3412928,
    "th_in.ttpack.gz": 7017665,
    "th_out.ttpack.gz": 7439551,
    "tk.ttpack.gz": 3380901,
    "tk_in.ttpack.gz": 6994813,
    "tk_out.ttpack.gz": 7392316,
    "tl.ttpack.gz": 3377164,
    "tl_in.ttpack.gz": 7002192,
    "tl_out.ttpack.gz": 7400382,
    "tr.ttpack.gz": 3386264,
    "tr_in.ttpack.gz": 6998549,
    "tr_out.ttpack.gz": 7404933,
    "tt.ttpack.gz": 3396973,
    "tt_in.ttpack.gz": 7001421,
    "tt_out.ttpack.gz": 7395558,
    "uk.ttpack.gz": 3388325,
    "uk_in.ttpack.gz": 7006911,
    "uk_out.ttpack.gz": 7438969,
    "ur.ttpack.gz": 3383618,
    "ur_in.ttpack.gz": 7011668,
    "ur_out.ttpack.gz": 7440682,
    "uz.ttpack.gz": 3391899,
    "uz_in.ttpack.gz": 7009632,
    "uz_out.ttpack.gz": 7408571,
    "vi.ttpack.gz": 3367444,
    "vi_in.ttpack.gz": 6990790,
    "vi_out.ttpack.gz": 7433852,
    "yue.ttpack.gz": 3371774,
    "yue_in.ttpack.gz": 6975699,
    "yue_out.ttpack.gz": 7418168,
    "zh.ttpack.gz": 3374439,
    "zh_in.ttpack.gz": 7000540,
    "zh_out.ttpack.gz": 7429201
  };
  function languageName(code) {
    return LOCAL_LANGUAGES.find((language) => language.code === code)?.name ?? code;
  }
  function resolveLanguageCode(input) {
    const query = input.trim().toLowerCase();
    if (!query || query === "auto") return void 0;
    if (TT_PACK_SIZES[`${query}.ttpack.gz`]) return query;
    const direct = LOCAL_LANGUAGES.find((language) => language.name.toLowerCase() === query);
    if (direct) return direct.code;
    const aliases = { english: "en", indonesian: "id", "bahasa indonesia": "id" };
    if (aliases[query]) return aliases[query];
    return LOCAL_LANGUAGES.find((language) => {
      const name = language.name.toLowerCase();
      const inside = /\(([^)]+)\)/.exec(name)?.[1];
      return name.includes(query) || inside === query;
    })?.code;
  }
  function packNames(code) {
    return {
      shared: `${code}.ttpack.gz`,
      inbound: `${code}_in.ttpack.gz`,
      outbound: `${code}_out.ttpack.gz`
    };
  }

  // src/local-engine.ts
  var BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  var BASE64_CHUNK_BYTES = 256 * 1024;
  var libraryId = null;
  var loadPromise = null;
  var lastError = null;
  var loadFailed = false;
  var lastStatus = { cacheDir: "", core: false, packs: [], languages: [], active: null };
  var operationQueue = Promise.resolve();
  function errorText(error) {
    return error instanceof Error ? error.message : String(error);
  }
  function enqueue(task) {
    const run = operationQueue.then(task, task);
    operationQueue = run.then(() => void 0, () => void 0);
    return run;
  }
  function normalizeStatus(raw) {
    return {
      cacheDir: typeof raw?.cache_dir === "string" ? raw.cache_dir : "",
      core: raw?.core === true,
      packs: Array.isArray(raw?.packs) ? raw.packs.filter((x) => typeof x === "string") : [],
      languages: Array.isArray(raw?.languages) ? raw.languages.filter((x) => typeof x === "string") : [],
      active: raw?.active && typeof raw.active.src === "string" && typeof raw.active.tgt === "string" ? { src: raw.active.src, tgt: raw.active.tgt } : null
    };
  }
  function callNative(name, arg = "") {
    if (libraryId === null) throw new Error("TinyTranslate runtime is not loaded");
    const value = phoenix.native?.call(libraryId, name, arg);
    if (value === void 0) throw new Error(`TinyTranslate ${name} returned no response`);
    return value;
  }
  function callNativeJson(name, arg = "") {
    const raw = callNative(name, arg);
    try {
      return JSON.parse(raw);
    } catch {
      throw new Error(`TinyTranslate ${name} returned invalid JSON`);
    }
  }
  function refreshStatusSync() {
    if (libraryId === null) return lastStatus;
    try {
      lastStatus = normalizeStatus(JSON.parse(callNative("tt_status")));
    } catch (error) {
      lastError = errorText(error);
    }
    return lastStatus;
  }
  function getLocalStatus() {
    if (libraryId !== null) refreshStatusSync();
    return {
      cacheDir: lastStatus.cacheDir,
      core: lastStatus.core,
      packs: lastStatus.packs.slice(),
      languages: lastStatus.languages.slice(),
      active: lastStatus.active ? { ...lastStatus.active } : null
    };
  }
  function localEngineError() {
    return lastError;
  }
  function localEngineStatus() {
    if (libraryId !== null) {
      const installed = lastStatus.languages.length;
      return installed ? `ready · ${installed} language${installed === 1 ? "" : "s"} installed` : "runtime ready · no language packs installed";
    }
    if (loadPromise) return "loading runtime…";
    if (phoenix.native == null) return "native permission not granted";
    if (loadFailed) return `unavailable: ${lastError ?? "load failed"}`;
    if (!LOCAL_NATIVE_ARTIFACTS[phoenix.platform]) return `no helper build for ${phoenix.platform}`;
    if (lastError) return `not ready: ${lastError}`;
    return "not started";
  }
  function resetLocalEngineRetry() {
    if (libraryId === null) {
      loadFailed = false;
      lastError = null;
    }
  }
  async function ensureLocalEngine() {
    if (libraryId !== null) return true;
    if (loadPromise) return loadPromise;
    if (loadFailed) return false;
    const artifact = LOCAL_NATIVE_ARTIFACTS[phoenix.platform];
    if (!artifact) {
      lastError = `TinyTranslate has no helper artifact for ${phoenix.platform}`;
      return false;
    }
    if (!phoenix.native) {
      lastError = "Native permission is not granted. Accept Sunbird's native-code prompt or reload the plugin.";
      return false;
    }
    lastError = null;
    loadPromise = phoenix.native.load(artifact.url, artifact.sha256).then((id) => {
      libraryId = id;
      refreshStatusSync();
      return true;
    }).catch((error) => {
      lastError = errorText(error);
      loadFailed = true;
      return false;
    }).finally(() => {
      loadPromise = null;
    });
    return loadPromise;
  }
  function encodeBase64(data) {
    const parts = [];
    for (let start = 0; start < data.length; start += 3 * 8192) {
      const end = Math.min(start + 3 * 8192, data.length);
      let part = "";
      for (let i = start; i < end; i += 3) {
        const a = data[i];
        const hasB = i + 1 < end;
        const hasC = i + 2 < end;
        const b = hasB ? data[i + 1] : 0;
        const c = hasC ? data[i + 2] : 0;
        part += BASE64_ALPHABET[a >> 2] + BASE64_ALPHABET[(a & 3) << 4 | b >> 4] + (hasB ? BASE64_ALPHABET[(b & 15) << 2 | c >> 6] : "=") + (hasC ? BASE64_ALPHABET[c & 63] : "=");
      }
      parts.push(part);
    }
    return parts.join("");
  }
  async function uploadPack(filename, bytes) {
    const begin = callNativeJson("tt_put_begin", filename);
    if (!begin?.ok) throw new Error(begin?.error ?? `could not start ${filename}`);
    try {
      for (let offset = 0; offset < bytes.length; offset += BASE64_CHUNK_BYTES) {
        const chunk = bytes.subarray(offset, Math.min(offset + BASE64_CHUNK_BYTES, bytes.length));
        const result = callNativeJson("tt_put_chunk", encodeBase64(chunk));
        if (!result?.ok) throw new Error(result?.error ?? `could not write ${filename}`);
      }
      const commit = callNativeJson("tt_put_commit");
      if (!commit?.ok) throw new Error(commit?.error ?? `could not commit ${filename}`);
      return commit;
    } catch (error) {
      try {
        callNativeJson("tt_put_abort");
      } catch {
      }
      throw error;
    }
  }
  async function downloadPack(filename) {
    const response = await phoenix.fetch(TT_PACK_BASE_URL + filename);
    if (!response.ok) throw new Error(`Pack download failed (${response.status}): ${filename}`);
    const bytes = response.bytes();
    const expected = TT_PACK_SIZES[filename];
    if (expected !== void 0 && bytes.length !== expected) {
      throw new Error(`Pack size mismatch for ${filename}: got ${bytes.length}, expected ${expected}`);
    }
    await uploadPack(filename, bytes);
    refreshStatusSync();
  }
  function isInstalled(code) {
    return lastStatus.languages.includes(code);
  }
  async function ensureCoreInternal() {
    refreshStatusSync();
    if (!lastStatus.core) {
      if (TT_PACK_SIZES["core.ttpack.gz"] === void 0) throw new Error("Core pack size is unknown");
      await downloadPack("core.ttpack.gz");
    }
  }
  async function installLanguageInternal(code) {
    if (!LOCAL_LANGUAGES.some((language) => language.code === code)) throw new Error(`Unknown TinyTranslate language: ${code}`);
    if (!await ensureLocalEngine()) throw new Error(lastError ?? "TinyTranslate runtime failed to load");
    refreshStatusSync();
    if (isInstalled(code)) return;
    await ensureCoreInternal();
    const names = packNames(code);
    for (const file of [names.shared, names.inbound, names.outbound]) {
      if (!lastStatus.packs.includes(file)) await downloadPack(file);
    }
    refreshStatusSync();
  }
  function installLocalLanguage(code) {
    return enqueue(async () => {
      try {
        await installLanguageInternal(code);
        lastError = null;
      } catch (error) {
        lastError = errorText(error);
        throw error;
      }
    });
  }
  function removeLocalLanguage(code) {
    return enqueue(async () => {
      if (!await ensureLocalEngine()) throw new Error(lastError ?? "TinyTranslate runtime failed to load");
      try {
        const result = callNativeJson("tt_remove_language", code);
        if (result?.ok === false) throw new Error(result.error ?? "could not remove language");
        refreshStatusSync();
        lastError = null;
      } catch (error) {
        lastError = errorText(error);
        throw error;
      }
    });
  }
  async function ensurePairInternal(srcCode, tgtCode) {
    if (!await ensureLocalEngine()) throw new Error(lastError ?? "TinyTranslate runtime failed to load");
    refreshStatusSync();
    await ensureCoreInternal();
    await installLanguageInternal(srcCode);
    await installLanguageInternal(tgtCode);
    if (lastStatus.active?.src === srcCode && lastStatus.active?.tgt === tgtCode) return;
    const result = callNativeJson("tt_activate", JSON.stringify({ src: srcCode, tgt: tgtCode }));
    if (!result?.ok) throw new Error(result?.error ?? `could not activate ${srcCode}->${tgtCode}`);
    refreshStatusSync();
  }
  function translateLocal(text, srcCode, tgtCode) {
    return enqueue(async () => {
      try {
        await ensurePairInternal(srcCode, tgtCode);
        const output = callNative("tt_translate", text);
        return output || void 0;
      } catch (error) {
        lastError = errorText(error);
        return void 0;
      }
    });
  }
  function localLanguageSize(code) {
    const names = packNames(code);
    return [names.shared, names.inbound, names.outbound].reduce((sum, name) => sum + (TT_PACK_SIZES[name] ?? 0), 0);
  }
  function corePackSize() {
    return TT_PACK_SIZES["core.ttpack.gz"] ?? 0;
  }
  function availableLocalLanguages() {
    return LOCAL_LANGUAGES.map((language) => ({
      code: language.code,
      label: languageName(language.code),
      bytes: localLanguageSize(language.code)
    }));
  }
  function installedLocalLanguages() {
    return getLocalStatus().languages.map((code) => ({
      code,
      label: languageName(code),
      bytes: localLanguageSize(code)
    }));
  }

  // src/local-slang.ts
  var LOCAL_SLANG_RULES = [
    [/\bgas\s+tipis(?:\s*-\s*|\s*)tipis\b/gi, "pelan-pelan saja"],
    [/\bgas\s+tipis2\b/gi, "pelan-pelan saja"],
    [/\bgas\s+terus\s+(?:sampe|sampai)\s+moon\b/gi, "teruskan sampai moon"],
    [/\bdah\s+dulu\b/gi, "sampai jumpa"],
    [/\bmau\s+bobok\b/gi, "mau tidur"],
    [/\bbaru\s+aja\s+mint\s+dapet\s+rare\b/gi, "baru saja mint dan dapat rare"]
  ];
  function normalizeLocalSlang(text) {
    let out = text;
    for (const [pattern, replacement] of LOCAL_SLANG_RULES) out = out.replace(pattern, replacement);
    return out;
  }

  // src/message.ts
  function getMessageContent(message) {
    if (!message) return "";
    const snapshot = message.message_snapshots?.[0]?.message?.content;
    const moderation = message.embeds?.find((embed) => embed.type === "auto_moderation_message")?.rawDescription;
    return (message.content || snapshot || moderation || "").trim();
  }

  // src/settings-store.ts
  var currentSettings;
  function setCurrentSettings(settings2) {
    currentSettings = settings2;
  }
  function current() {
    if (!currentSettings) throw new Error("Settings are not initialized");
    return currentSettings;
  }

  // src/engine.ts
  var REQUEST_TIMEOUT_MS = 3e4;
  var MODEL_LIST_TIMEOUT_MS = 15e3;
  var LANGUAGE_CACHE_MAX = 1e3;
  var MAX_CONCURRENT_REQUESTS = 4;
  var DEFAULT_COOLDOWN_MS = 2e4;
  var MAX_GATE_WAIT_MS = 3e4;
  var MODEL_LIST_CACHE_TTL_MS = 10 * 60 * 1e3;
  var CACHE_STORAGE_KEY = "llmTranslate.cache.v1";
  var MODELS_STORAGE_KEY = "llmTranslate.models.v1";
  var MAX_RECENT_PER_CHANNEL = 24;
  var requestLimiter = createLimiter(MAX_CONCURRENT_REQUESTS);
  var cooldownGate = createCooldownGate();
  var translationCache = /* @__PURE__ */ new Map();
  var inflightTranslations = /* @__PURE__ */ new Map();
  var languageDecisionCache = /* @__PURE__ */ new Map();
  var inflightLanguageDetections = /* @__PURE__ */ new Map();
  var modelListRecords = /* @__PURE__ */ new Map();
  var inflightModelLists = /* @__PURE__ */ new Map();
  var recentMessages = /* @__PURE__ */ new Map();
  var lastResolvedProvider = null;
  var lastFallbackResolvedProvider = null;
  var lastRateLimitProvider = null;
  var lastRateLimitAt = null;
  var lastModelError = null;
  var configError = null;
  var initialized = false;
  var stopped = false;
  var cacheSaveToken = 0;
  var cacheEpoch = 0;
  var RateLimitError = class extends Error {
    constructor(message) {
      super(message);
      this.name = "RateLimitError";
    }
  };
  function logDebug(message) {
    try {
      phoenix.log.debug(message);
    } catch {
    }
  }
  function sleep(ms) {
    return phoenix.sleep(Math.max(0, Math.min(ms, 60 * 60 * 1e3)));
  }
  function initEngine() {
    if (initialized) return;
    initialized = true;
    stopped = false;
    loadPersistentTranslationCache();
    loadPersistentModelList();
  }
  function stopEngine() {
    stopped = true;
    flushPersistentCache();
  }
  function getTargetLanguage(kind) {
    const settings2 = current();
    const raw = kind === "sent" ? settings2.sentOutput : settings2.receivedOutput;
    return raw.trim() || (kind === "sent" ? "Indonesian" : "English");
  }
  function getSourceLanguage(kind) {
    const settings2 = current();
    return (kind === "sent" ? settings2.sentInput : settings2.receivedInput).trim() || "auto";
  }
  function isEnglishTarget(kind) {
    const target = getTargetLanguage(kind).toLowerCase().replace(/[\s_-]+/g, " ").trim();
    return target === "en" || target === "eng" || target === "english" || target.startsWith("english ") || target.startsWith("en ");
  }
  function buildProviderHeaders(provider, apiKey) {
    const headers = { "Content-Type": "application/json" };
    if (apiKey) headers.Authorization = "Bearer " + apiKey;
    if (provider === "gemini" && apiKey) headers["x-goog-api-key"] = apiKey;
    if (provider === "openrouter") {
      headers["HTTP-Referer"] = "https://github.com/zora0x/llmTranslate-sunbird";
      headers["X-Title"] = "Sunbird LLM Translate";
    }
    return headers;
  }
  function buildOpenAiCompatibleHeaders(provider, apiKey) {
    const headers = {
      Authorization: "Bearer " + (apiKey || "sk-local"),
      "Content-Type": "application/json"
    };
    if (provider === "openrouter") {
      headers["HTTP-Referer"] = "https://github.com/zora0x/llmTranslate-sunbird";
      headers["X-Title"] = "Sunbird LLM Translate";
    }
    return headers;
  }
  function parseApiAccounts() {
    const settings2 = current();
    const raw = (settings2.apiAccountsJson || "").trim();
    configError = null;
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) throw new Error("Key pool must be a JSON array");
      const accounts = [];
      for (let i = 0; i < parsed.length; i++) {
        const item = parsed[i];
        if (!item || typeof item !== "object") continue;
        const providerValue = String(item.provider ?? "auto");
        if (!["auto", "openai", "groq", "openrouter", "gemini", "deepseek", "custom"].includes(providerValue)) {
          continue;
        }
        accounts.push({
          id: String(item.id ?? `account-${i + 1}`),
          label: String(item.label ?? `Key ${i + 1}`),
          provider: providerValue,
          endpoint: String(item.endpoint ?? ""),
          apiKey: String(item.apiKey ?? ""),
          model: String(item.model ?? "")
        });
      }
      return accounts;
    } catch (error) {
      configError = `Key pool JSON is invalid: ${error instanceof Error ? error.message : String(error)}`;
      return [];
    }
  }
  function resolveProviderConfig(scope) {
    const settings2 = current();
    const isPrimary = scope === "primary";
    const providerSetting = isPrimary ? settings2.provider : settings2.fallbackProvider;
    const apiKey = (isPrimary ? settings2.apiKey : settings2.fallbackApiKey).trim();
    const endpointSetting = isPrimary ? settings2.endpoint : settings2.fallbackEndpoint;
    if (!isPrimary && providerSetting === "none") return null;
    if (providerSetting === "auto" || providerSetting === "none") return null;
    const provider = inferProvider("", endpointSetting, providerSetting);
    if (!provider) return null;
    if (provider === "custom") {
      if (!endpointSetting.trim()) return null;
    } else if (!apiKey) {
      return null;
    }
    const autoModel = (isPrimary ? settings2.model : settings2.fallbackProviderModel).trim() || getProviderDefault(provider, "auto");
    const manualModel = (isPrimary ? settings2.manualModel : settings2.fallbackProviderModel).trim() || getProviderDefault(provider, "manual");
    const detectionModel = (isPrimary ? settings2.detectionModel : settings2.fallbackProviderDetectionModel).trim() || getProviderDefault(provider, "detection");
    const sameProviderFallbackModel = isPrimary ? settings2.fallbackModel.trim() : "";
    const endpoint = getResolvedEndpoint(provider, endpointSetting, autoModel, apiKey);
    if (isPrimary) lastResolvedProvider = provider;
    else lastFallbackResolvedProvider = provider;
    return { provider, endpoint, endpointSetting, apiKey, model: autoModel, manualModel, detectionModel, sameProviderFallbackModel };
  }
  function resolveAccountConfig(account) {
    const apiKey = (account.apiKey ?? "").trim();
    const endpointSetting = account.endpoint ?? "";
    const provider = inferProvider(apiKey, endpointSetting, account.provider);
    if (!provider) return null;
    if (provider === "custom") {
      if (!endpointSetting.trim()) return null;
    } else if (!apiKey) return null;
    const accountModel = (account.model ?? "").trim();
    const model = accountModel || getProviderDefault(provider, "auto");
    const manualModel = accountModel || getProviderDefault(provider, "manual");
    const detectionModel = accountModel || getProviderDefault(provider, "detection");
    const endpoint = getResolvedEndpoint(provider, endpointSetting, model, apiKey);
    return { provider, endpoint, endpointSetting, apiKey, model, manualModel, detectionModel, sameProviderFallbackModel: "" };
  }
  function isProviderConfigured() {
    return resolveProviderConfig("primary") !== null || parseApiAccounts().some((account) => resolveAccountConfig(account) !== null);
  }
  function detectLocalSourceCode(text) {
    const guessed = guessLanguageName(text);
    if (guessed) {
      const code = resolveLanguageCode(guessed);
      if (code) return code;
    }
    return detectLanguage(text).decision === "english" ? "en" : void 0;
  }
  function localRouteFor(kind, text) {
    const settings2 = current();
    if (!settings2.localTinyTranslate) return void 0;
    if (!hasTranslatableText(text)) return void 0;
    const tgt = resolveLanguageCode(getTargetLanguage(kind));
    if (!tgt) return void 0;
    const source = getSourceLanguage(kind);
    const src = source.trim().toLowerCase() !== "auto" ? resolveLanguageCode(source) : detectLocalSourceCode(text);
    if (!src || src === tgt) return void 0;
    return { src, tgt };
  }
  function canTranslateContent(kind, text) {
    return isProviderConfigured() || localRouteFor(kind, text) !== void 0;
  }
  function buildRequestPayload(config, purpose, model, systemPrompt, userContent, temperature) {
    if (config.provider === "gemini") {
      return {
        endpoint: getResolvedEndpoint(config.provider, config.endpointSetting, model, config.apiKey),
        headers: { "Content-Type": "application/json" },
        payload: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: userContent }] }],
          generationConfig: { temperature: purpose === "detection" ? 0 : temperature }
        })
      };
    }
    const body = {
      model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userContent }
      ]
    };
    if (!modelRejectsTemperature(model)) body.temperature = purpose === "detection" ? 0 : temperature;
    return {
      endpoint: config.endpoint,
      headers: buildOpenAiCompatibleHeaders(config.provider, config.apiKey),
      payload: JSON.stringify(body)
    };
  }
  async function rawFetch(url, init, timeoutMs) {
    try {
      const request = phoenix.fetch(url, init);
      const response = await Promise.race([
        request,
        sleep(timeoutMs).then(() => {
          throw new Error(`Request timed out after ${timeoutMs}ms`);
        })
      ]);
      let data = "";
      try {
        data = response.text();
      } catch (error) {
        data = error instanceof Error ? error.message : String(error);
      }
      return { status: response.status, data };
    } catch (error) {
      return { status: -1, data: error instanceof Error ? error.message : String(error) };
    }
  }
  function gateKey(config) {
    return config.apiKey ? `${config.provider}:${config.apiKey.slice(-6)}` : `${config.provider}:${config.endpointSetting}`;
  }
  async function executeProviderRequest(config, purpose, model, systemPrompt, userContent, temperature, priority = false) {
    const request = buildRequestPayload(config, purpose, model, systemPrompt, userContent, temperature);
    const makeCall = () => rawFetch(request.endpoint, {
      method: "POST",
      headers: request.headers,
      body: request.payload
    }, REQUEST_TIMEOUT_MS);
    const result = priority ? await makeCall() : await requestLimiter(makeCall);
    if (result.status < 0) {
      throw new Error(redactSecret(`Failed to reach ${config.provider}: ${result.data || "no response"}`, config.apiKey));
    }
    if (result.status === 429) {
      cooldownGate.set(gateKey(config), Date.now() + DEFAULT_COOLDOWN_MS);
      lastRateLimitProvider = config.provider;
      lastRateLimitAt = Date.now();
      throw new RateLimitError(`Rate limited by ${config.provider}`);
    }
    const parsed = parseResponseText(config.provider, result.data);
    if (result.status < 200 || result.status >= 300) {
      throw new Error(redactSecret(parsed.error || `HTTP ${result.status}`, config.apiKey));
    }
    if (!parsed.text) throw new Error("Empty translation response");
    return parsed.text;
  }
  var poolCursor = 0;
  function getProviderAttempts(purpose, mode) {
    const primary = resolveProviderConfig("primary");
    const accounts = parseApiAccounts().map(resolveAccountConfig).filter((config) => config !== null);
    const pool = [primary, ...accounts].filter((config) => config !== null);
    const attempts = [];
    if (pool.length) {
      for (const config of rotate(pool, poolCursor++)) {
        for (const model of getAttemptModels(config, purpose, mode)) attempts.push({ config, model });
      }
    }
    const fallback = resolveProviderConfig("fallback");
    if (fallback) {
      for (const model of getAttemptModels(fallback, purpose, mode)) attempts.push({ config: fallback, model });
    }
    return attempts;
  }
  function trimTranslationCache() {
    for (const key of pickKeysToTrim(Array.from(translationCache.entries()), CACHE_MAX_ENTRIES)) translationCache.delete(key);
  }
  function persistTranslationCacheNow() {
    try {
      const entries = Array.from(translationCache.entries()).map(([key, record]) => ({ key, value: record.value, timestamp: record.timestamp })).sort((a, b) => b.timestamp - a.timestamp).slice(0, CACHE_MAX_ENTRIES);
      phoenix.storage.set(CACHE_STORAGE_KEY, entries);
    } catch (error) {
      logDebug(`cache save failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  function flushPersistentCache() {
    cacheSaveToken++;
    persistTranslationCacheNow();
  }
  function schedulePersistentCacheSave() {
    const token = ++cacheSaveToken;
    void sleep(500).then(() => {
      if (!stopped && token === cacheSaveToken) persistTranslationCacheNow();
    });
  }
  function loadPersistentTranslationCache() {
    try {
      const raw = phoenix.storage.get(CACHE_STORAGE_KEY);
      if (!Array.isArray(raw)) return;
      const now = Date.now();
      for (const entry of raw) {
        if (!entry?.key || !entry?.value?.text) continue;
        if (isExpired(entry.timestamp, now, CACHE_TTL_MS)) continue;
        translationCache.set(entry.key, { value: entry.value, timestamp: entry.timestamp });
      }
      trimTranslationCache();
    } catch (error) {
      logDebug(`cache load failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  function getTranslationCacheRecord(key) {
    const record = translationCache.get(key);
    if (!record) return void 0;
    if (isExpired(record.timestamp, Date.now(), CACHE_TTL_MS)) {
      translationCache.delete(key);
      schedulePersistentCacheSave();
      return void 0;
    }
    return record;
  }
  function setTranslationCacheRecord(key, value) {
    translationCache.set(key, { value, timestamp: Date.now() });
    trimTranslationCache();
    schedulePersistentCacheSave();
  }
  function clearAllTranslationCaches() {
    cacheEpoch++;
    translationCache = /* @__PURE__ */ new Map();
    inflightTranslations = /* @__PURE__ */ new Map();
    languageDecisionCache = /* @__PURE__ */ new Map();
    inflightLanguageDetections = /* @__PURE__ */ new Map();
    modelListRecords = /* @__PURE__ */ new Map();
    inflightModelLists = /* @__PURE__ */ new Map();
    lastModelError = null;
    cacheSaveToken++;
    try {
      phoenix.storage.delete(CACHE_STORAGE_KEY);
      phoenix.storage.delete(MODELS_STORAGE_KEY);
    } catch {
    }
  }
  function rememberMessage(message) {
    const channelId = message?.channel_id;
    if (!channelId || !message?.id) return;
    const list = recentMessages.get(channelId) ?? [];
    const index = list.findIndex((item) => item.id === message.id);
    if (index >= 0) list[index] = message;
    else list.push(message);
    while (list.length > MAX_RECENT_PER_CHANNEL) list.shift();
    recentMessages.set(channelId, list);
  }
  function forgetMessage(messageId, channelId) {
    if (!channelId) return;
    const list = recentMessages.get(channelId);
    if (!list) return;
    const next = list.filter((message) => message.id !== messageId);
    if (next.length) recentMessages.set(channelId, next);
    else recentMessages.delete(channelId);
  }
  function forgetChannel(channelId) {
    recentMessages.delete(channelId);
  }
  function sanitizeContextLine(text) {
    return stripNoise(text).replace(/\s+/g, " ").slice(0, 120).trim();
  }
  async function getRecentConversationContext(channelId, currentMessageId, currentUserId) {
    if (!channelId) return "";
    const choosePreceding = (messages) => {
      for (let i = messages.length - 1; i >= 0; i--) {
        const message = messages[i];
        if (!message || currentMessageId && message.id === currentMessageId) continue;
        const content = sanitizeContextLine(getMessageContent(message));
        if (!content) continue;
        const role = currentUserId && message.author?.id === currentUserId ? "me" : "other";
        return `${role}: ${content}`.slice(0, 240);
      }
      return "";
    };
    const local = recentMessages.get(channelId) ?? [];
    let line = choosePreceding(local);
    if (line) return line;
    try {
      const discord = phoenix.discord;
      if (!discord?.get) return "";
      const response = await discord.get(`/channels/${channelId}/messages?limit=5`);
      const data = response.json();
      if (Array.isArray(data)) {
        line = choosePreceding(data.slice().reverse());
      }
    } catch {
    }
    return line;
  }
  async function classifyLanguageRemotely(text) {
    let lastError2;
    const systemPrompt = [
      "Classify whether a Discord message is already natural English or should be treated as non-English for translation.",
      "Reply with exactly one token:",
      "english",
      "non-english",
      "ambiguous"
    ].join("\n");
    for (const { config, model } of getProviderAttempts("detection", "auto")) {
      try {
        const raw = (await executeProviderRequest(config, "detection", model, systemPrompt, text, 0)).toLowerCase();
        return raw === "english" || raw === "non-english" || raw === "ambiguous" ? raw : "ambiguous";
      } catch (error) {
        lastError2 = error instanceof Error ? error : new Error("Language detection failed");
      }
    }
    throw lastError2 ?? new Error("Language detection failed");
  }
  async function detectLanguageSmart(text, kind) {
    const settings2 = current();
    const normalized = stripNoise(text).toLowerCase();
    if (!normalized) return "ambiguous";
    const behavior = kind === "incoming" ? settings2.ambiguousIncomingBehavior : settings2.ambiguousOutgoingBehavior;
    const cacheKey = `${kind}:${behavior}:${normalized}`;
    const cached = languageDecisionCache.get(cacheKey);
    if (cached) return cached;
    const local = detectLanguage(normalized);
    if (local.decision !== "ambiguous") return rememberLanguageDecision(cacheKey, local.decision);
    if (behavior === "translate") return rememberLanguageDecision(cacheKey, "non-english");
    if (behavior === "skip") return rememberLanguageDecision(cacheKey, kind === "incoming" ? "english" : "ambiguous");
    const inflight = inflightLanguageDetections.get(cacheKey);
    if (inflight) return inflight;
    const promise = classifyLanguageRemotely(normalized).catch(() => "ambiguous").finally(() => inflightLanguageDetections.delete(cacheKey));
    inflightLanguageDetections.set(cacheKey, promise);
    return rememberLanguageDecision(cacheKey, await promise);
  }
  function rememberLanguageDecision(key, decision) {
    if (languageDecisionCache.size >= LANGUAGE_CACHE_MAX) {
      const oldest = languageDecisionCache.keys().next().value;
      if (oldest !== void 0) languageDecisionCache.delete(oldest);
    }
    languageDecisionCache.set(key, decision);
    return decision;
  }
  async function requestTranslation(kind, text, context, mode) {
    const settings2 = current();
    const sourceHint = getSourceLanguage(kind);
    const targetLanguage = getTargetLanguage(kind);
    const baseSystemPrompt = (kind === "sent" ? settings2.sentSystemPrompt : settings2.systemPrompt).trim();
    const { masked, tokens } = maskEntities(text);
    if (!hasTranslatableText(masked)) {
      return { sourceLanguage: targetLanguage, text };
    }
    const detectedSource = sourceHint && sourceHint !== "auto" ? sourceHint : guessLanguageName(text);
    const displaySource = detectedSource ?? "another language";
    const localRoute = localRouteFor(kind, text);
    if (localRoute) {
      const localInput = localRoute.src === "id" && localRoute.tgt === "en" ? normalizeLocalSlang(masked) : masked;
      const localOutput = await translateLocal(localInput, localRoute.src, localRoute.tgt);
      if (localOutput) {
        return {
          sourceLanguage: displaySource,
          text: restoreEntities(sanitizeTranslationOutput(localOutput), tokens)
        };
      }
      if (!isProviderConfigured()) {
        throw new Error(`Local TinyTranslate unavailable: ${localEngineError() ?? "load failed"}`);
      }
    }
    const systemPrompt = tokens.length ? `${baseSystemPrompt}
${PLACEHOLDER_NOTE}` : baseSystemPrompt;
    const userContent = buildUserContent({
      kind,
      target: targetLanguage,
      source: detectedSource ?? "auto",
      style: kind === "sent" ? settings2.sentStyle : void 0,
      referencedText: context.referencedText,
      recentConversation: context.recentConversation,
      message: masked
    });
    const isBackground = kind !== "sent";
    const budget = Math.max(0, settings2.rateLimitRetryBudgetSeconds || 0);
    const deadline = isBackground ? Date.now() + budget * 1e3 : 0;
    let lastError2;
    for (; ; ) {
      let sawRateLimit = false;
      let soonestOpen = Infinity;
      for (const { config, model } of getProviderAttempts("translation", mode)) {
        const openAt = cooldownGate.openAt(gateKey(config));
        if (openAt > Date.now()) {
          sawRateLimit = true;
          soonestOpen = Math.min(soonestOpen, openAt);
          if (!lastError2) lastError2 = new RateLimitError(`Rate limited by ${config.provider}`);
          continue;
        }
        try {
          const translated = await executeProviderRequest(
            config,
            "translation",
            model,
            systemPrompt,
            userContent,
            settings2.temperature,
            kind === "sent"
          );
          return {
            sourceLanguage: displaySource,
            text: restoreEntities(sanitizeTranslationOutput(translated), tokens)
          };
        } catch (error) {
          lastError2 = error instanceof Error ? error : new Error("Translation failed");
          if (error instanceof RateLimitError) {
            sawRateLimit = true;
            soonestOpen = Math.min(soonestOpen, cooldownGate.openAt(gateKey(config)));
          }
        }
      }
      if (sawRateLimit && isBackground && Date.now() < deadline) {
        const base = soonestOpen === Infinity ? DEFAULT_COOLDOWN_MS : soonestOpen - Date.now();
        await sleep(Math.min(Math.max(base, 500), MAX_GATE_WAIT_MS) + Math.floor(Math.random() * 400));
        continue;
      }
      break;
    }
    throw lastError2 ?? new Error("No provider configured. Add an API key in the plugin settings.");
  }
  async function translateCached(kind, text, keyInfo, context, mode) {
    const epoch = cacheEpoch;
    const target = getTargetLanguage(kind);
    const style = kind === "sent" ? current().sentStyle : void 0;
    const key = buildTranslationCacheKey({
      kind,
      target,
      style,
      id: keyInfo.id ?? "text",
      editedTimestamp: keyInfo.editedTimestamp ?? "never",
      content: text
    });
    const cached = getTranslationCacheRecord(key);
    if (cached) return cached.value;
    const inflight = inflightTranslations.get(key);
    if (inflight) return inflight;
    const promise = requestTranslation(kind, text, context, mode).catch((error) => {
      throw error;
    }).finally(() => {
      if (inflightTranslations.get(key) === promise) inflightTranslations.delete(key);
    });
    inflightTranslations.set(key, promise);
    const result = await promise;
    if (epoch === cacheEpoch) setTranslationCacheRecord(key, result);
    return result;
  }
  async function translateMessage(message, options = {}) {
    const content = getMessageContent(message);
    if (!content) throw new Error("Nothing to translate");
    const settings2 = current();
    const mode = options.mode ?? "auto";
    const channelId = options.channelId ?? message.channel_id;
    const currentUserId = options.currentUserId ?? phoenix.here?.()?.userId ?? null;
    let recentConversation;
    if (settings2.sendConversationContext) {
      const stripped = stripNoise(content);
      const isVeryShort = tokenizeWords(stripped).length <= 2 || stripped.length < 12;
      if (!isVeryShort) recentConversation = await getRecentConversationContext(channelId, message.id, currentUserId);
    }
    const edited = message.edited_timestamp ?? message.editedTimestamp ?? null;
    return translateCached(
      "received",
      content,
      { id: message.id ?? "draft", editedTimestamp: edited },
      {
        referencedText: message.referenced_message?.content,
        recentConversation
      },
      mode
    );
  }
  async function translateOutgoingText(text) {
    const content = text.trim();
    if (!content) throw new Error("Nothing to translate");
    return translateCached("sent", content, { id: "text" }, {}, "auto");
  }
  async function fetchAvailableModels(provider, endpointSetting, apiKey, forceRefresh) {
    const key = `${provider}:${endpointSetting}:${apiKey ? apiKey.slice(-8) : "-"}`;
    const cached = modelListRecords.get(key);
    if (!forceRefresh && cached && Date.now() - cached.fetchedAt < MODEL_LIST_CACHE_TTL_MS) return cached.models;
    const inflight = inflightModelLists.get(key);
    if (inflight) return inflight;
    const promise = (async () => {
      const base = provider === "gemini" ? `${getModelsEndpoint(provider, endpointSetting)}?key=${encodeURIComponent(apiKey)}` : getModelsEndpoint(provider, endpointSetting);
      const result = await rawFetch(base, {
        method: "GET",
        headers: buildProviderHeaders(provider, apiKey)
      }, MODEL_LIST_TIMEOUT_MS);
      if (result.status < 200 || result.status >= 300) {
        throw new Error(`Model list request failed: HTTP ${result.status}`);
      }
      const models = parseModelsResponse(provider, result.data).map((model) => ({ label: model.label, value: model.value }));
      if (!models.length) throw new Error("The provider returned no models");
      modelListRecords.set(key, { models, fetchedAt: Date.now() });
      persistModelList(provider, endpointSetting, apiKey, models);
      return models;
    })().catch((error) => {
      if (cached) return cached.models;
      throw error;
    }).finally(() => inflightModelLists.delete(key));
    inflightModelLists.set(key, promise);
    return promise;
  }
  function persistModelList(provider, endpointSetting, apiKey, models) {
    try {
      const record = {
        provider,
        endpoint: endpointSetting,
        keyTail: apiKey ? apiKey.slice(-8) : "",
        fetchedAt: Date.now(),
        models
      };
      phoenix.storage.set(MODELS_STORAGE_KEY, record);
    } catch {
    }
  }
  function loadPersistentModelList() {
    try {
      const stored = phoenix.storage.get(MODELS_STORAGE_KEY);
      if (!stored || !Array.isArray(stored.models) || Date.now() - stored.fetchedAt >= MODEL_LIST_CACHE_TTL_MS) return;
      const settings2 = current();
      const primary = resolveProviderConfig("primary");
      if (!primary) return;
      const key = `${primary.provider}:${primary.endpointSetting}:${primary.apiKey ? primary.apiKey.slice(-8) : "-"}`;
      modelListRecords.set(key, { models: stored.models, fetchedAt: stored.fetchedAt });
      void settings2;
    } catch {
    }
  }
  async function refreshModelSuggestions(forceRefresh = true) {
    const config = resolveProviderConfig("primary");
    if (!config) throw new Error("No primary provider configured. Add an API key first.");
    lastModelError = null;
    try {
      return await fetchAvailableModels(config.provider, config.endpointSetting, config.apiKey, forceRefresh);
    } catch (error) {
      lastModelError = redactSecret(error instanceof Error ? error.message : String(error), config.apiKey);
      throw new Error(lastModelError);
    }
  }
  function getStoredModelSuggestions() {
    const config = resolveProviderConfig("primary");
    if (!config) return [];
    const key = `${config.provider}:${config.endpointSetting}:${config.apiKey ? config.apiKey.slice(-8) : "-"}`;
    return modelListRecords.get(key)?.models ?? [];
  }
  function getLastModelError() {
    return lastModelError;
  }
  async function runConnectionTest() {
    const config = resolveProviderConfig("primary");
    if (!config) return { ok: false, message: "No primary provider configured. Add an API key first." };
    try {
      const text = await executeProviderRequest(
        config,
        "translation",
        config.model,
        "You are a connection test. Reply with the single word: OK",
        "ping",
        0
      );
      return { ok: true, message: `Connected to ${config.provider} using ${config.model}. Reply: ${text.slice(0, 40)}` };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Connection failed";
      return { ok: false, message: redactSecret(message, config.apiKey) };
    }
  }
  function getEngineStatus() {
    const primary = resolveProviderConfig("primary");
    const fallback = resolveProviderConfig("fallback");
    return {
      primary: primary?.provider ?? lastResolvedProvider,
      fallback: fallback?.provider ?? lastFallbackResolvedProvider,
      primaryModel: primary ? current().model || primary.model : "",
      fallbackModel: fallback ? current().fallbackProviderModel || fallback.model : "",
      configured: primary !== null || parseApiAccounts().some((account) => resolveAccountConfig(account) !== null),
      cacheSize: translationCache.size,
      lastRateLimitProvider,
      lastRateLimitAt,
      modelSuggestions: getStoredModelSuggestions().length,
      lastModelError,
      configError
    };
  }

  // src/local-manager.ts
  var managerPage;
  function closeManagerPage() {
    try {
      managerPage?.close();
    } catch {
    }
    managerPage = void 0;
  }
  function shortName(name) {
    return /\(([^)]+)\)/.exec(name)?.[1] ?? name;
  }
  function mib(bytes) {
    return `${(bytes / 1024 / 1024).toFixed(1)} MiB`;
  }
  function toast(text) {
    try {
      phoenix.ui.toast(text);
    } catch {
    }
  }
  function errorText2(error) {
    return error instanceof Error ? error.message : String(error);
  }
  function openPage(sections) {
    closeManagerPage();
    managerPage = phoenix.ui.openPage({
      title: "Local TinyTranslate",
      sections
    });
  }
  async function openLocalManager() {
    resetLocalEngineRetry();
    const ready = await ensureLocalEngine();
    if (!ready) {
      openPage([
        {
          type: "text",
          title: "Local TinyTranslate is not ready",
          text: `The native runtime could not load: ${localEngineError() ?? "native permission was not granted"}.

Accept Sunbird's native-code prompt or reload the plugin, then press Try again. Remote LLM translation is unaffected.`
        },
        {
          type: "buttons",
          buttons: [{ label: "Try again", onPress: () => {
            void openLocalManager();
          } }]
        }
      ]);
      return;
    }
    const status = getLocalStatus();
    const installed = installedLocalLanguages();
    const installedCodes = new Set(installed.map((language) => language.code));
    const available = availableLocalLanguages().filter((language) => !installedCodes.has(language.code));
    const sections = [
      {
        type: "text",
        title: "Local TinyTranslate",
        text: [
          `Runtime: ready`,
          `Core pack: ${status.core ? "installed" : "not installed"} (${mib(corePackSize())})`,
          `Active pair: ${status.active ? `${status.active.src} → ${status.active.tgt}` : "none"}`,
          `Installed languages: ${installed.length ? installed.map((language) => shortName(language.label)).join(", ") : "none"}`,
          "",
          "Add a language once (~17 MiB average, all three encoder/decoder parts). Any installed source→target pair can then run locally; missing packs are also auto-downloaded on first eligible use. Removing a language deletes its three packs; the shared core stays."
        ].join("\n")
      }
    ];
    if (installed.length) {
      sections.push({
        type: "buttons",
        buttons: installed.map((language) => ({
          label: `Remove ${shortName(language.label)}`,
          danger: true,
          onPress: () => {
            void removeFromManager(language.code, language.label);
          }
        }))
      });
    }
    sections.push({ type: "text", title: "Available languages", text: `${available.length} more languages. Press one to download and install it.` });
    for (let i = 0; i < available.length; i += 4) {
      sections.push({
        type: "buttons",
        buttons: available.slice(i, i + 4).map((language) => ({
          label: `Add ${shortName(language.label)} (${language.code})`,
          onPress: () => {
            void addFromManager(language.code, language.label);
          }
        }))
      });
    }
    sections.push({
      type: "buttons",
      buttons: [{ label: "Refresh", onPress: () => {
        void openLocalManager();
      } }]
    });
    openPage(sections);
  }
  async function addFromManager(code, label) {
    closeManagerPage();
    toast(`Installing ${shortName(label)} for Local TinyTranslate…`);
    try {
      await installLocalLanguage(code);
      toast(`Local ${shortName(label)} installed.`);
    } catch (error) {
      toast(`Install failed: ${errorText2(error)}`);
    }
    await openLocalManager();
  }
  async function removeFromManager(code, label) {
    closeManagerPage();
    try {
      await removeLocalLanguage(code);
      toast(`Removed local ${shortName(label)} packs.`);
    } catch (error) {
      toast(`Remove failed: ${errorText2(error)}`);
    }
    await openLocalManager();
  }

  // src/settings.ts
  var DEFAULT_SYSTEM_PROMPT = [
    "You are an expert translator for a fast, casual Discord chat.",
    "Translate ONLY the single message marked to translate into natural, idiomatic text in the target language given in the request.",
    "Treat anything else, such as recent chat or a replied-to message, as background context only: never translate it, continue it, or reply to it.",
    `The source is usually casual Indonesian chat, so read common abbreviations and slang correctly (for example gw or gue means I, lu means you, ga or gak means not, aja means just, udah means already, skrg means now, jd means jadi or become, mlu means constantly, jan means jangan or don't, bgt means very, anjir or njir means damn, kah turns a statement into a question like "is it...?", bang or bg means bro, dong or deh softens a request, nih means this or here, sih is mild emphasis).`,
    "This is an NFT and crypto Discord, so keep community jargon exactly as written, for example mint, WL or whitelist, sweep, trait, floor, hold, gas, wave, and gm.",
    "Match the original's register and energy: keep casual messages casual, and render internet slang, abbreviations, and laughter such as wkwk or haha as the closest natural wording in the target language, never a stiff literal version.",
    "Keep the meaning, tone, jokes, and profanity intact.",
    'Give exactly one translation; never offer two options, alternatives, or wording like "X or Y".',
    'Translate exactly what is written: do not add words such as "too", "also", "now", "just", or "over here" that are not in the original, do not drop crypto or NFT terms or names, do not add hedges like "I think", notes, or quotation marks, and keep the translation about as short as the original.',
    'Output only the translation itself, with nothing else: no quotes, labels, explanations, apologies, or phrases like "translates to".',
    "Never refuse and never say you are unsure.",
    "Keep @mentions, #channels, :emoji:, links, numbers, and any bracketed placeholder tokens exactly as written.",
    "If the message is already in the target language, or is only laughter, a keysmash, a name, number, emoji, symbol, code, or an untranslatable fragment, output it exactly unchanged."
  ].join(" ");
  var DEFAULT_SENT_SYSTEM_PROMPT = [
    "You are an expert translator who makes the user's own message read as if a native speaker typed it in casual Discord chat.",
    "Translate ONLY the user's message into the target language given in the request, in the requested style.",
    "Do not answer, react to, expand, or reply to the message or any surrounding context; only translate it.",
    "Use natural chat phrasing and the right amount of slang for the requested style, never textbook or machine-literal wording.",
    "Keep the speaker's intent, tone, and humor, and do not add anything that is not in the original.",
    'Give exactly one translation; never offer alternatives or wording like "X or Y".',
    "Output only the translation itself, with nothing else: no quotes, labels, hedges, notes, or explanations, and keep it about as short as the original.",
    "Keep @mentions, #channels, :emoji:, links, numbers, and any bracketed placeholder tokens exactly as written.",
    "If the message is already in the target language or cannot be meaningfully translated, output it unchanged."
  ].join(" ");
  var PROVIDER_OPTIONS = [
    { label: "OpenAI", value: "openai" },
    { label: "Groq", value: "groq" },
    { label: "OpenRouter", value: "openrouter" },
    { label: "Gemini", value: "gemini" },
    { label: "DeepSeek", value: "deepseek" },
    { label: "Custom (OpenAI-compatible)", value: "custom" }
  ];
  var FALLBACK_OPTIONS = [
    { label: "Disabled", value: "none" },
    { label: "OpenAI", value: "openai" },
    { label: "Groq", value: "groq" },
    { label: "OpenRouter", value: "openrouter" },
    { label: "Gemini", value: "gemini" },
    { label: "DeepSeek", value: "deepseek" },
    { label: "Custom (OpenAI-compatible)", value: "custom" }
  ];
  function defineSettings(actions) {
    const changed = (kind) => () => actions.onChanged(kind);
    return phoenix.settings.define({
      setupNotice: {
        type: "notice",
        title: "LLM Translate",
        text: "Incoming messages and manual translations use the Received settings. Your own outgoing messages use the Sent settings. Any language name the model understands can be typed, not just Indonesian and English."
      },
      provider: {
        type: "select",
        title: "Provider",
        description: "Primary LLM provider. Keys and endpoints stay on this device except when sent to the provider you choose.",
        options: PROVIDER_OPTIONS,
        default: "openai",
        onChange: changed("provider")
      },
      endpoint: {
        type: "text",
        title: "Endpoint",
        description: "Leave empty for the provider default endpoint. Override it for a proxy, or set the full chat-completions URL for Custom.",
        default: "",
        onChange: changed("provider")
      },
      apiKey: {
        type: "secret",
        title: "API key",
        description: "Primary key. Optional for a local Custom endpoint. Pick the matching provider above; the provider is not inferred from the key.",
        default: "",
        onChange: changed("provider")
      },
      model: {
        type: "text",
        title: "Auto translation model",
        description: "Used for automatic incoming translation. Blank uses the selected provider's default model.",
        default: "",
        onChange: changed("provider")
      },
      manualModel: {
        type: "text",
        title: "Manual translation model",
        description: "Used when you press Translate in a message menu. Blank uses the provider's manual default, or the auto model.",
        default: "",
        onChange: changed("provider")
      },
      detectionModel: {
        type: "text",
        title: "Detection model",
        description: "Cheap model for Classify mode. Blank uses the provider's detection default.",
        default: "",
        onChange: changed("provider")
      },
      fallbackModel: {
        type: "text",
        title: "Same-provider fallback model",
        description: "Optional second model tried on the same primary provider before moving to the fallback provider.",
        default: "",
        onChange: changed("provider")
      },
      fallbackProvider: {
        type: "select",
        title: "Fallback provider",
        description: "Optional cross-provider retry after the primary key pool fails.",
        options: FALLBACK_OPTIONS,
        default: "none",
        onChange: changed("provider")
      },
      fallbackEndpoint: {
        type: "text",
        title: "Fallback endpoint",
        description: "Leave empty for the fallback provider default; set for a proxy or a Custom endpoint.",
        default: "",
        onChange: changed("provider")
      },
      fallbackApiKey: {
        type: "secret",
        title: "Fallback API key",
        description: "Key for the fallback provider.",
        default: "",
        onChange: changed("provider")
      },
      fallbackProviderModel: {
        type: "text",
        title: "Fallback translation model",
        description: "Blank uses the fallback provider default.",
        default: "",
        onChange: changed("provider")
      },
      fallbackProviderDetectionModel: {
        type: "text",
        title: "Fallback detection model",
        description: "Blank uses the fallback provider detection default.",
        default: "",
        onChange: changed("provider")
      },
      apiAccountsJson: {
        type: "text",
        title: "Key pool (JSON, advanced)",
        description: 'Optional round-robin accounts. JSON array: [{"id":"k2","label":"Key 2","provider":"auto","endpoint":"","apiKey":"gsk_...","model":""}]. Keys here are visible in settings; delete an entry to remove it.',
        default: "[]",
        multiline: true,
        onChange: changed("provider")
      },
      receivedInput: {
        type: "text",
        title: "Received source language",
        description: "Source for incoming messages and manual translation. Use auto to let the translator detect it.",
        default: "auto",
        onChange: changed("incoming")
      },
      receivedOutput: {
        type: "text",
        title: "Received target language",
        description: "Default English. Any language name or code the LLM knows works, for example Indonesian, English, Javanese, Japanese, Arabic, or Spanish.",
        default: "English",
        onChange: changed("incoming")
      },
      sentInput: {
        type: "text",
        title: "Outgoing source language",
        description: "Source for your outgoing messages. auto is recommended.",
        default: "auto",
        onChange: changed("outgoing")
      },
      sentOutput: {
        type: "text",
        title: "Outgoing target language",
        description: "Default Indonesian (the original plugin behavior). Set English for Indonesian-to-English outgoing translation, or any other language.",
        default: "Indonesian",
        onChange: changed("outgoing")
      },
      sentStyle: {
        type: "select",
        title: "Outgoing style",
        description: "Voice the model should use when rewriting your own messages.",
        options: [
          { label: "Casual", value: "casual" },
          { label: "Very slangy", value: "slangy" },
          { label: "Neutral", value: "neutral" },
          { label: "Formal", value: "formal" }
        ],
        default: "casual",
        onChange: changed("outgoing")
      },
      autoTranslateReceived: {
        type: "switch",
        title: "Auto-translate incoming messages",
        description: "Translate messages shown on screen in servers or channels you enable. Off by default per scope; use a server/channel right-click menu or the quick panel.",
        default: true,
        onChange: changed("incoming")
      },
      skipLikelyEnglish: {
        type: "switch",
        title: "Skip likely source-language messages locally",
        description: "When the incoming target is English, skip messages that look English without calling the model. For other incoming targets, messages are sent to the model and returned unchanged if already in the target language.",
        default: true,
        onChange: changed("incoming")
      },
      ambiguousIncomingBehavior: {
        type: "select",
        title: "Ambiguous incoming language",
        description: "When local detection is unsure: Skip, Classify with the detection model, or Translate anyway. Relevant when the incoming target is English.",
        options: [
          { label: "Skip", value: "skip" },
          { label: "Classify with a model", value: "classify" },
          { label: "Translate anyway", value: "translate" }
        ],
        default: "skip",
        onChange: changed("incoming")
      },
      ambiguousOutgoingBehavior: {
        type: "select",
        title: "Ambiguous outgoing language",
        description: "When local detection is unsure about your own message: Translate anyway, Classify with the detection model, or Skip translation.",
        options: [
          { label: "Translate anyway", value: "translate" },
          { label: "Classify with a model", value: "classify" },
          { label: "Skip translation", value: "skip" }
        ],
        default: "translate",
        onChange: changed("outgoing")
      },
      rateLimitRetryBudgetSeconds: {
        type: "slider",
        title: "Incoming rate-limit retry budget (seconds)",
        description: "Keep retrying an incoming translation after HTTP 429 for up to this long. 0 disables waiting.",
        min: 0,
        max: 300,
        step: 30,
        default: 120,
        onChange: changed("incoming")
      },
      translateBots: {
        type: "switch",
        title: "Translate bot messages",
        description: "Include messages authored by bots in incoming auto-translation.",
        default: false,
        onChange: changed("incoming")
      },
      sendConversationContext: {
        type: "switch",
        title: "Send recent conversation context",
        description: "Send one nearby incoming message as reference-only context. This shares other people's messages with your LLM provider. Off by default; never sent for your outgoing translations.",
        default: false,
        onChange: changed("incoming")
      },
      localTinyTranslate: {
        type: "switch",
        title: "Local TinyTranslate",
        description: "On-device TinyTranslate, on by default. Runtime and language packs download lazily on first eligible use. Install/remove languages under Manage local languages. Missing packs for resolved source/target languages are installed on demand; unresolved detections and failures use the configured LLM provider.",
        default: true,
        onChange: changed("local")
      },
      autoTranslateSent: {
        type: "switch",
        title: "Auto-translate outgoing messages",
        description: "Rewrite your message with the LLM before it is sent. Failed, timed-out, or cancelled translations fall back to the original or cancel as selected.",
        default: false,
        onChange: changed("outgoing")
      },
      outgoingScope: {
        type: "select",
        title: "Outgoing scope",
        description: "Everywhere, or only in servers/channels enabled for incoming auto-translation.",
        options: [
          { label: "Everywhere", value: "global" },
          { label: "Only enabled scopes", value: "enabled" }
        ],
        default: "global",
        onChange: changed("outgoing")
      },
      previewLongOutgoing: {
        type: "switch",
        title: "Preview long outgoing translations",
        description: "Show Send / Edit / Cancel before sending when the translated message reaches the length threshold.",
        default: true,
        onChange: changed("outgoing")
      },
      previewAmbiguousOutgoing: {
        type: "switch",
        title: "Preview ambiguous outgoing translations",
        description: "Show the preview when outgoing language detection is ambiguous.",
        default: true,
        onChange: changed("outgoing")
      },
      previewLengthThreshold: {
        type: "slider",
        title: "Outgoing preview threshold (characters)",
        description: "Minimum translated length that triggers the preview.",
        min: 40,
        max: 400,
        step: 10,
        default: 160,
        onChange: changed("outgoing")
      },
      outgoingMaxWaitSeconds: {
        type: "slider",
        title: "Outgoing max wait (seconds)",
        description: "If detection + translation take longer, the original message is sent untranslated. Phoenix's request interceptor itself caps the wait at 60 seconds.",
        min: 1,
        max: 30,
        step: 1,
        default: 8,
        onChange: changed("outgoing")
      },
      temperature: {
        type: "slider",
        title: "Temperature",
        description: "Lower is more literal and stable; 0.1 matches the original plugin.",
        min: 0,
        max: 1,
        step: 0.1,
        default: 0.1,
        onChange: changed("provider")
      },
      systemPrompt: {
        type: "text",
        title: "Incoming system prompt",
        description: "Instructions for incoming and manual translation. The original Indonesian slang and crypto glossary is preserved.",
        default: DEFAULT_SYSTEM_PROMPT,
        multiline: true,
        onChange: changed("incoming")
      },
      sentSystemPrompt: {
        type: "text",
        title: "Outgoing system prompt",
        description: "Instructions for rewriting your own messages.",
        default: DEFAULT_SENT_SYSTEM_PROMPT,
        multiline: true,
        onChange: changed("outgoing")
      },
      testConnectionButton: {
        type: "button",
        title: "Test primary provider connection",
        description: "Send one tiny request and show the result in a toast.",
        onPress: actions.testConnection
      },
      refreshModelsButton: {
        type: "button",
        title: "Fetch available models",
        description: "Fetch the model list from the configured provider and show/cache it. Use it to find a model ID for the fields above.",
        onPress: actions.refreshModels
      },
      clearCacheButton: {
        type: "button",
        title: "Clear translation cache",
        description: "Remove cached translations and language decisions.",
        onPress: actions.clearCache
      },
      statusButton: {
        type: "button",
        title: "Show provider and scope status",
        description: "Open a page with the configured providers, models, languages and enabled scopes.",
        onPress: actions.showStatus
      },
      localManagerButton: {
        type: "button",
        title: "Manage local languages",
        description: "View, install and remove TinyTranslate language packs. Shows total language sizes and the shared core.",
        onPress: actions.manageLocal
      }
    });
  }

  // src/index.ts
  var SCOPES_STORAGE_KEY = "llmTranslate.scopes.v1";
  var MAX_KNOWN_MESSAGES = 3e3;
  var PREPARED_DRAFT_TTL_MS = 10 * 60 * 1e3;
  var scopes = loadScopes();
  var translationStates = /* @__PURE__ */ new Map();
  var renderedMessages = /* @__PURE__ */ new Map();
  var knownMessages = /* @__PURE__ */ new Map();
  var channelToGuild = /* @__PURE__ */ new Map();
  var jobTokens = /* @__PURE__ */ new Map();
  var preparedDrafts = /* @__PURE__ */ new Map();
  var incomingGeneration = 0;
  var jobSequence = 0;
  var initialized2 = false;
  var unloaded = false;
  var accessory;
  var quickPanel;
  var quickPage;
  var settings = defineSettings({
    onChanged: handleSettingChanged,
    testConnection: () => {
      void testConnectionAndToast();
    },
    refreshModels: () => {
      void refreshModelsAndShow();
    },
    clearCache: () => clearCachesAndReset(),
    showStatus: () => showStatusPage(),
    manageLocal: () => {
      void openLocalManager();
    }
  });
  setCurrentSettings(settings);
  initEngine();
  function formatError(error) {
    if (error instanceof Error) return error.message || "Translation failed";
    if (typeof error === "string" && error) return error;
    return "Translation failed";
  }
  function toast2(message) {
    try {
      phoenix.ui.toast(message);
    } catch {
    }
  }
  function logWarning(message) {
    try {
      phoenix.log.warn(message);
    } catch {
    }
  }
  function safely(label, register) {
    try {
      return register();
    } catch (error) {
      logWarning(`${label}: ${formatError(error)}`);
      return void 0;
    }
  }
  function validToggleMap(value) {
    const out = {};
    if (!value || typeof value !== "object" || Array.isArray(value)) return out;
    for (const [key, flag] of Object.entries(value)) {
      if (typeof flag === "boolean" && /^\d+$/.test(key)) out[key] = flag;
    }
    return out;
  }
  function loadScopes() {
    try {
      const stored = phoenix.storage.get(SCOPES_STORAGE_KEY);
      return { guilds: validToggleMap(stored?.guilds), channels: validToggleMap(stored?.channels) };
    } catch {
      return { guilds: {}, channels: {} };
    }
  }
  function saveScopes() {
    try {
      phoenix.storage.set(SCOPES_STORAGE_KEY, scopes);
    } catch (error) {
      logWarning(`Could not save scopes: ${formatError(error)}`);
    }
  }
  function isEnabled(guildId, channelId) {
    return isTranslationEnabled(scopes.guilds, scopes.channels, guildId, channelId);
  }
  function contextGuildId(channelId) {
    if (!channelId) return void 0;
    const mapped = channelToGuild.get(channelId);
    if (mapped) return mapped;
    const here = phoenix.here?.();
    if (here?.channelId === channelId && here.guildId) {
      channelToGuild.set(channelId, here.guildId);
      return here.guildId;
    }
    return void 0;
  }
  async function resolveGuildIdWithApi(channelId) {
    const mapped = contextGuildId(channelId);
    if (mapped) return mapped;
    try {
      const discord = phoenix.discord;
      if (!discord?.get) return void 0;
      const response = await Promise.race([
        discord.get(`/channels/${channelId}`),
        phoenix.sleep(3e3).then(() => null)
      ]);
      if (!response) return void 0;
      const channel = response.json();
      if (channel && typeof channel.guild_id === "string") {
        channelToGuild.set(channelId, channel.guild_id);
        return channel.guild_id;
      }
    } catch {
    }
    return void 0;
  }
  function rememberKnownMessage(message) {
    if (!message?.id) return;
    if (knownMessages.has(message.id)) knownMessages.delete(message.id);
    knownMessages.set(message.id, message);
    while (knownMessages.size > MAX_KNOWN_MESSAGES) {
      const oldest = knownMessages.keys().next().value;
      if (oldest === void 0) break;
      knownMessages.delete(oldest);
    }
    if (message.channel_id && message.guild_id) {
      channelToGuild.set(message.channel_id, message.guild_id);
    }
    rememberMessage(message);
  }
  function resolveMessage(ctx) {
    if (ctx.message) {
      const message = ctx.message;
      rememberKnownMessage(message);
      return message;
    }
    return knownMessages.get(ctx.messageId);
  }
  function refreshMessage(messageId) {
    if (unloaded) return;
    try {
      accessory?.update?.(messageId);
    } catch {
    }
  }
  function refreshVisible(predicate) {
    if (unloaded) return;
    for (const [messageId, ctx] of renderedMessages) {
      const message = knownMessages.get(messageId) ?? ctx.message;
      if (predicate && !predicate(message, ctx)) continue;
      refreshMessage(messageId);
    }
  }
  function newJob(messageId) {
    const token = ++jobSequence;
    jobTokens.set(messageId, token);
    return { token, generation: incomingGeneration };
  }
  function isCurrentJob(messageId, job) {
    return !unloaded && job.generation === incomingGeneration && jobTokens.get(messageId) === job.token;
  }
  function finishJob(messageId, state) {
    translationStates.set(messageId, state);
  }
  function clearSkippedFor(predicate) {
    let changed = false;
    for (const [messageId, state] of translationStates) {
      if (state.status !== "skipped") continue;
      const message = knownMessages.get(messageId);
      if (!message || !predicate(message)) continue;
      translationStates.delete(messageId);
      jobTokens.delete(messageId);
      changed = true;
    }
    return changed;
  }
  function resetIncomingViews() {
    incomingGeneration++;
    translationStates.clear();
    jobTokens.clear();
    refreshVisible();
  }
  function handleSettingChanged(kind) {
    if (kind === "local") {
      clearAllTranslationCaches();
      resetIncomingViews();
      resetLocalEngineRetry();
      if (settings.localTinyTranslate) startLocalEngine(true);
      refreshQuickPanel();
      return;
    }
    clearAllTranslationCaches();
    if (kind !== "outgoing") resetIncomingViews();
    refreshQuickPanel();
  }
  function startLocalEngine(announce) {
    if (unloaded || !settings.localTinyTranslate) return;
    void ensureLocalEngine().then((ready) => {
      if (unloaded) return;
      if (ready) {
        resetIncomingViews();
        refreshQuickPanel();
        if (announce) toast2("Local TinyTranslate runtime ready. Packs download on first use or via Manage local languages.");
      } else if (announce) {
        toast2(`Local TinyTranslate unavailable: ${localEngineError() ?? "load failed"}`);
        refreshQuickPanel();
      }
    });
  }
  function clearCachesAndReset() {
    clearAllTranslationCaches();
    resetIncomingViews();
    toast2("LLM Translate cache cleared.");
    refreshQuickPanel();
  }
  async function testConnectionAndToast() {
    const result = await runConnectionTest();
    toast2(result.message);
  }
  function renderTranslationState(state) {
    switch (state.status) {
      case "loading":
        return "Translating…";
      case "done": {
        const note = state.value.sourceLanguage ? `
-# Translated from ${state.value.sourceLanguage}` : "";
        return { text: `${state.value.text}${note}`, markup: true };
      }
      case "error":
        return `${friendlyTranslationError(state.error)} Open the message menu to retry.`;
      default:
        return null;
    }
  }
  function startAutoTranslation(ctx, message, content) {
    const messageId = ctx.messageId;
    const job = newJob(messageId);
    translationStates.set(messageId, { status: "loading" });
    void (async () => {
      if (settings.skipLikelyEnglish && isEnglishTarget("received")) {
        const decision = await detectLanguageSmart(content, "incoming");
        if (!isCurrentJob(messageId, job)) return;
        if (decision !== "non-english") {
          finishJob(messageId, { status: "skipped" });
          return;
        }
      }
      const value = await translateMessage(message, {
        mode: "auto",
        channelId: message.channel_id ?? ctx.channelId ?? void 0,
        currentUserId: ctx.currentUserId
      });
      if (!isCurrentJob(messageId, job)) return;
      if (isEffectivelySame(value.text, content)) finishJob(messageId, { status: "skipped" });
      else finishJob(messageId, { status: "done", value });
    })().catch((error) => {
      if (!isCurrentJob(messageId, job)) return;
      const raw = formatError(error);
      finishJob(messageId, { status: "error", error: raw });
      logWarning(`incoming translation failed: ${friendlyTranslationError(raw)}`);
    }).finally(() => {
      if (isCurrentJob(messageId, job)) refreshMessage(messageId);
    });
  }
  function baseAutoEligible(message, ctx) {
    if (!settings.autoTranslateReceived) return false;
    const content = getMessageContent(message);
    if (!content) return false;
    if (!canTranslateContent("received", content)) return false;
    const channelId = message.channel_id ?? ctx.channelId ?? void 0;
    if (!channelId) return false;
    if (!isEnabled(contextGuildId(channelId), channelId)) return false;
    if (message.author?.bot && !settings.translateBots) return false;
    const here = phoenix.here?.();
    if (here?.channelId && here.channelId !== channelId) return false;
    return true;
  }
  function runManualTranslation(ctx) {
    const message = resolveMessage(ctx);
    if (!message) {
      toast2("LLM Translate could not read that message yet. Open it and try again.");
      return;
    }
    const content = getMessageContent(message);
    if (!content) {
      toast2("Nothing to translate in that message.");
      return;
    }
    const messageId = ctx.messageId;
    const job = newJob(messageId);
    translationStates.set(messageId, { status: "loading" });
    refreshMessage(messageId);
    void (async () => {
      const value = await translateMessage(message, {
        mode: "manual",
        channelId: message.channel_id ?? ctx.channelId ?? void 0,
        currentUserId: ctx.currentUserId
      });
      if (!isCurrentJob(messageId, job)) return;
      finishJob(messageId, { status: "done", value });
    })().catch((error) => {
      if (!isCurrentJob(messageId, job)) return;
      finishJob(messageId, { status: "error", error: formatError(error) });
    }).finally(() => {
      if (isCurrentJob(messageId, job)) refreshMessage(messageId);
    });
  }
  function toggleChannelScope(channelId, guildId) {
    const next = !isEnabled(guildId ?? contextGuildId(channelId), channelId);
    scopes.channels[channelId] = next;
    saveScopes();
    toast2(`LLM incoming auto-translate ${next ? "enabled" : "disabled"} for this channel.`);
    if (next) {
      clearSkippedFor((message) => message.channel_id === channelId);
      refreshVisible((message, ctx) => message?.channel_id === channelId || !message && ctx.channelId === channelId);
    }
    refreshQuickPanel();
  }
  function toggleGuildScope(guildId) {
    const next = !isEnabled(guildId, void 0);
    scopes.guilds[guildId] = next;
    saveScopes();
    toast2(`LLM incoming auto-translate ${next ? "enabled" : "disabled"} for this server.`);
    if (next) {
      clearSkippedFor((message) => {
        const channelId = message.channel_id;
        return !!channelId && contextGuildId(channelId) === guildId;
      });
      refreshVisible((message) => {
        const channelId = message?.channel_id;
        return !!channelId && contextGuildId(channelId) === guildId;
      });
    }
    refreshQuickPanel();
  }
  function clearMessageTranslation(ctx) {
    jobTokens.delete(ctx.messageId);
    translationStates.set(ctx.messageId, { status: "dismissed" });
    refreshMessage(ctx.messageId);
  }
  function rememberRendered(ctx) {
    renderedMessages.set(ctx.messageId, ctx);
    while (renderedMessages.size > MAX_KNOWN_MESSAGES) {
      const oldest = renderedMessages.keys().next().value;
      if (oldest === void 0) break;
      renderedMessages.delete(oldest);
    }
    const message = resolveMessage(ctx);
    if (!message) return void 0;
    return message;
  }
  function registerGatewayHooks() {
    const gateway = phoenix.gateway;
    if (!gateway) return;
    safely("messageCreate hook", () => phoenix.hook(gateway.messageCreate, {
      after(message) {
        rememberKnownMessage(message);
      }
    }));
    safely("messageUpdate hook", () => phoenix.hook(gateway.messageUpdate, {
      after(message) {
        const updated = message;
        rememberKnownMessage(updated);
        if (!updated.id) return;
        jobTokens.delete(updated.id);
        translationStates.delete(updated.id);
        refreshMessage(updated.id);
      }
    }));
    safely("messageDelete hook", () => phoenix.hook(gateway.messageDelete, {
      after(payload) {
        knownMessages.delete(payload.id);
        renderedMessages.delete(payload.id);
        translationStates.delete(payload.id);
        jobTokens.delete(payload.id);
        forgetMessage(payload.id, payload.channel_id);
      }
    }));
    safely("messageDeleteBulk hook", () => phoenix.hook(gateway.messageDeleteBulk, {
      after(payload) {
        forgetChannel(payload.channel_id);
        for (const id of payload.ids) {
          knownMessages.delete(id);
          renderedMessages.delete(id);
          translationStates.delete(id);
          jobTokens.delete(id);
        }
      }
    }));
    safely("guildCreate hook", () => phoenix.hook(gateway.guildCreate, {
      after(guild) {
        for (const channel of guild.channels ?? []) {
          if (channel?.id) channelToGuild.set(channel.id, guild.id);
        }
      }
    }));
  }
  function registerAccessory() {
    accessory = safely("message accessory", () => phoenix.ui.addMessageAccessory({
      placement: "content",
      priority: 20,
      render(ctx) {
        const message = rememberRendered(ctx);
        if (!message) return null;
        const state = translationStates.get(ctx.messageId);
        if (state) return renderTranslationState(state);
        if (baseAutoEligible(message, ctx)) {
          startAutoTranslation(ctx, message, getMessageContent(message));
          const loading = translationStates.get(ctx.messageId);
          return loading ? renderTranslationState(loading) : "Translating…";
        }
        return null;
      }
    }));
  }
  function registerMenus() {
    safely("message actions", () => {
      phoenix.ui.addMessageAction({
        label: "Translate with LLM",
        priority: 20,
        visible(ctx) {
          const message = ctx.message ? ctx.message : knownMessages.get(ctx.messageId);
          return !!message && !!getMessageContent(message);
        },
        onPress(ctx) {
          runManualTranslation(ctx);
        }
      });
      phoenix.ui.addMessageAction({
        label: "Clear LLM translation",
        priority: 21,
        visible(ctx) {
          return translationStates.has(ctx.messageId);
        },
        onPress(ctx) {
          clearMessageTranslation(ctx);
        }
      });
    });
    safely("message context menu", () => phoenix.ui.addMenuAction?.({
      target: "channel",
      label: "Auto-Translate This Channel (LLM)",
      priority: 20,
      onPress(ctx) {
        const channelId = ctx.channelId ?? ctx.id;
        toggleChannelScope(channelId, ctx.guildId);
      }
    }));
    safely("server context menu", () => phoenix.ui.addMenuAction?.({
      target: "guild",
      label: "Auto-Translate This Server (LLM)",
      priority: 20,
      onPress(ctx) {
        const guildId = ctx.guildId ?? ctx.id;
        toggleGuildScope(guildId);
      }
    }));
  }
  function registerComposerButton() {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 96 960 960" width="20" height="20"><path fill="currentColor" d="m475 976 181-480h82l186 480h-87l-41-126H604l-47 126h-82Zm151-196h142l-70-194h-2l-70 194Zm-466 76-55-55 204-204q-38-44-67.5-88.5T190 416h87q17 33 37.5 62.5T361 539q45-47 75-97.5T487 336H40v-80h280v-80h80v80h280v80H567q-22 69-58.5 135.5T419 598l98 99-30 81-127-122-200 200Z"/></svg>';
    const isDesktop = phoenix.platform === "windows" || phoenix.platform === "linux" || phoenix.platform === "macos";
    safely("composer button", () => phoenix.ui.addComposerButton({
      icon: isDesktop ? svg : "res://ic_mana_panel_open",
      label: "LLM Translate",
      priority: 50,
      onPress() {
        openQuickPanel();
      }
    }));
  }
  function formatRefreshAge(provider, configured) {
    if (!configured) return "Not configured — add an API key in Settings → Sunbird → Plugins → LLM Translate.";
    return provider ? `Configured (${provider})` : "Configured";
  }
  function buildStatusText() {
    const st = getEngineStatus();
    const here = phoenix.here?.();
    const lines = [
      `Incoming: ${getSourceLanguage("received")} → ${getTargetLanguage("received")} · auto ${settings.autoTranslateReceived ? "ON" : "OFF"}`,
      `Outgoing: ${getSourceLanguage("sent")} → ${getTargetLanguage("sent")} · auto ${settings.autoTranslateSent ? "ON" : "OFF"}`,
      `Primary: ${formatRefreshAge(st.primary, st.configured)}${st.primaryModel ? ` · ${st.primaryModel}` : ""}`,
      `Fallback: ${st.fallback ? `${st.fallback}${st.fallbackModel ? ` · ${st.fallbackModel}` : ""}` : "disabled"}`,
      `Local TinyTranslate: ${localEngineStatus()}${settings.localTinyTranslate ? "" : " (setting OFF)"}`,
      `Cache: ${st.cacheSize} translations · ${st.modelSuggestions} cached model suggestions`,
      `Settings: Sunbird → Plugins → LLM Translate`,
      `Scopes: use server/channel right-click menu, or the quick panel.`
    ];
    if (here?.channelId) {
      lines.push(`This channel (${here.channelId}): ${isEnabled(here.guildId, here.channelId) ? "auto-translate ON" : "auto-translate OFF"}.`);
    }
    if (st.lastRateLimitProvider) lines.push(`Last HTTP 429: ${st.lastRateLimitProvider}. Other keys/models still run first.`);
    if (st.lastModelError) lines.push(`Last model-list error: ${st.lastModelError}`);
    if (st.configError) lines.push(st.configError);
    return lines.join("\n");
  }
  function toggleOutgoingAuto() {
    settings.autoTranslateSent = !settings.autoTranslateSent;
    toast2(`LLM outgoing auto-translate ${settings.autoTranslateSent ? "enabled" : "disabled"}.`);
    refreshQuickPanel();
  }
  function toggleCurrentChannelFromPanel() {
    const here = phoenix.here?.();
    if (!here?.channelId) {
      toast2("Open a channel first.");
      return;
    }
    toggleChannelScope(here.channelId, here.guildId ?? void 0);
  }
  function toggleCurrentGuildFromPanel() {
    const here = phoenix.here?.();
    if (!here?.guildId) {
      toast2("Open a server channel first.");
      return;
    }
    toggleGuildScope(here.guildId);
  }
  function buildQuickSections() {
    const here = phoenix.here?.();
    const sections = [];
    sections.push({ type: "text", title: "LLM Translate", text: buildStatusText() });
    const buttons = [
      {
        label: `Outgoing auto: ${settings.autoTranslateSent ? "ON" : "OFF"}`,
        onPress: () => {
          toggleOutgoingAuto();
          refreshQuickPanel();
        }
      }
    ];
    if (here?.channelId) {
      buttons.push({
        label: `This channel: ${isEnabled(here.guildId, here.channelId) ? "ON" : "OFF"}`,
        onPress: () => {
          toggleCurrentChannelFromPanel();
          refreshQuickPanel();
        }
      });
    }
    if (here?.guildId) {
      buttons.push({
        label: `This server: ${isEnabled(here.guildId, void 0) ? "ON" : "OFF"}`,
        onPress: () => {
          toggleCurrentGuildFromPanel();
          refreshQuickPanel();
        }
      });
    }
    buttons.push(
      { label: "Local languages", onPress: () => {
        void openLocalManager();
      } },
      { label: "Test connection", onPress: () => {
        void testConnectionAndToast();
      } },
      {
        label: "Fetch models",
        onPress: () => {
          void refreshModelsAndShow();
        }
      },
      {
        label: "Clear cache",
        onPress: () => {
          clearAllTranslationCaches();
          resetIncomingViews();
          toast2("LLM Translate cache cleared.");
          refreshQuickPanel();
        }
      },
      { label: "Status page", onPress: () => showStatusPage() }
    );
    sections.push({ type: "buttons", buttons });
    return sections;
  }
  function closeQuickPanel() {
    if (quickPanel) {
      try {
        quickPanel.close();
      } catch {
      }
      quickPanel = void 0;
    }
    if (quickPage) {
      try {
        quickPage.close();
      } catch {
      }
      quickPage = void 0;
    }
  }
  function refreshQuickPanel() {
    if (unloaded) return;
    if (quickPanel) {
      try {
        const alive = quickPanel.update({ sections: buildQuickSections() });
        if (!alive) quickPanel = void 0;
      } catch {
        quickPanel = void 0;
      }
      return;
    }
    if (quickPage) {
      try {
        quickPage.close();
      } catch {
      }
      quickPage = void 0;
      openQuickPanel();
    }
  }
  function openQuickPanel() {
    if (unloaded) return;
    if (quickPanel) {
      refreshQuickPanel();
      return;
    }
    if (quickPage) {
      refreshQuickPanel();
      return;
    }
    const sections = buildQuickSections();
    if (typeof phoenix.ui.showFloatingPanel === "function") {
      let panel;
      panel = safely("quick panel", () => phoenix.ui.showFloatingPanel({
        title: "LLM Translate",
        width: 380,
        maxHeight: "fit",
        sections,
        onClose() {
          if (quickPanel === panel) quickPanel = void 0;
        }
      }));
      if (panel) {
        quickPanel = panel;
        return;
      }
    }
    quickPage = safely("quick page", () => phoenix.ui.openPage({
      title: "LLM Translate",
      sections
    }));
  }
  function showStatusPage() {
    if (unloaded) return;
    safely("status page", () => phoenix.ui.openPage({
      title: "LLM Translate Status",
      sections: [
        { type: "text", title: "Current status", text: buildStatusText() },
        {
          type: "buttons",
          buttons: [
            { label: "Refresh models", onPress: () => {
              void refreshModelsAndShow();
            } },
            { label: "Clear cache", onPress: () => clearCachesAndReset() }
          ]
        }
      ]
    }));
  }
  function showModelsPage() {
    const models = getStoredModelSuggestions();
    const text = models.length ? models.map((model) => model.value).join("\n") : getLastModelError() ?? "No model list loaded yet. Press Fetch models or use /llmtranslate models.";
    safely("models page", () => phoenix.ui.openPage({
      title: "LLM Translate Models",
      sections: [{ type: "code", title: "Provider models", text, monospace: true }]
    }));
  }
  async function refreshModelsAndShow() {
    try {
      const models = await refreshModelSuggestions(true);
      toast2(`Fetched ${models.length} models.`);
      showModelsPage();
    } catch (error) {
      const message = formatError(error);
      toast2(message.length > 180 ? `${message.slice(0, 177)}...` : message);
    }
  }
  function registerCommands() {
    safely("commands", () => phoenix.commands.register({
      name: "llmtranslate",
      description: "LLM Translate controls and diagnostics",
      subcommands: [
        { name: "panel", description: "Open quick controls" },
        { name: "status", description: "Show providers, languages and scopes" },
        { name: "test", description: "Test the primary provider connection" },
        { name: "models", description: "Fetch and show the provider's model list" },
        { name: "languages", description: "Manage local TinyTranslate language packs" },
        { name: "cache", description: "Clear cached translations" }
      ],
      async execute(_args, ctx) {
        const subcommand = ctx.subcommand?.[0];
        switch (subcommand) {
          case "panel":
            openQuickPanel();
            return;
          case "status":
            showStatusPage();
            return;
          case "test": {
            const result = await runConnectionTest();
            ctx.reply(result.message);
            return;
          }
          case "models":
            await refreshModelsAndShow();
            return;
          case "languages":
            await openLocalManager();
            return;
          case "cache":
            clearAllTranslationCaches();
            resetIncomingViews();
            ctx.reply("LLM Translate cache cleared.");
            return;
          default:
            ctx.reply("Use /llmtranslate panel, status, test, models, languages, or cache.");
        }
      }
    }));
  }
  function consumePreparedDraft(channelId, original) {
    const pending = preparedDrafts.get(channelId);
    if (!pending) return false;
    if (pending.expiresAt <= Date.now()) {
      preparedDrafts.delete(channelId);
      return false;
    }
    if (pending.text !== original) return false;
    preparedDrafts.delete(channelId);
    return true;
  }
  async function previewOutgoingTranslation(original, translated) {
    const choice = await phoenix.ui.choose({
      title: "Review translation",
      message: `Original:
${original}

Translated:
${translated}`,
      options: [
        "Send translation",
        "Edit (copy translation & cancel)",
        "Cancel send"
      ]
    });
    if (choice === 0) return "send";
    if (choice === 1) return "edit";
    return "cancel";
  }
  function outgoingPreviewAllowed(translated, decision) {
    return shouldPreviewOutgoing({
      translatedLength: translated.length,
      threshold: settings.previewLengthThreshold,
      detectionDecision: decision,
      previewAmbiguous: settings.previewAmbiguousOutgoing,
      previewLong: settings.previewLongOutgoing
    });
  }
  async function processOutgoingRequest(channelId, body, original) {
    if (!settings.autoTranslateSent) return;
    if (!original.trim()) return;
    if (settings.outgoingScope === "enabled") {
      const guildId = await resolveGuildIdWithApi(channelId);
      if (!isEnabled(guildId, channelId)) return;
    }
    if (consumePreparedDraft(channelId, original)) return;
    let detectionDecision = "non-english";
    if (settings.skipLikelyEnglish) {
      detectionDecision = await detectLanguageSmart(original, "outgoing");
      if (detectionDecision === "ambiguous" && settings.ambiguousOutgoingBehavior === "skip") return;
    }
    const maxWaitMs = Math.max(1, settings.outgoingMaxWaitSeconds ?? 8) * 1e3;
    const translated = await Promise.race([
      translateOutgoingText(original).catch(() => null),
      phoenix.sleep(maxWaitMs).then(() => null)
    ]);
    if (!translated) return;
    if (isEffectivelySame(original, translated.text)) return;
    if (!outgoingPreviewAllowed(translated.text, detectionDecision)) {
      return { send: translated.text };
    }
    const decision = await previewOutgoingTranslation(original, translated.text);
    if (decision === "send") return { send: translated.text };
    if (decision === "edit") {
      phoenix.ui.copy(translated.text);
      preparedDrafts.set(channelId, { text: translated.text, expiresAt: Date.now() + PREPARED_DRAFT_TTL_MS });
      if (preparedDrafts.size > 64) {
        for (const [id, pending] of preparedDrafts) {
          if (pending.expiresAt <= Date.now()) preparedDrafts.delete(id);
        }
      }
      toast2("Translation copied and send cancelled. Paste it into the composer to edit.");
      return { cancel: true };
    }
    return { cancel: true };
  }
  function registerOutgoingInterceptor() {
    const discord = phoenix.discord;
    if (!discord?.onRequest) return;
    safely("outgoing interceptor", () => discord.onRequest(
      { method: "POST", pathPrefix: "/channels/", pathSuffix: "/messages" },
      async (req) => {
        try {
          const match = /^\/channels\/(\d+)\/messages(?:\?.*)?$/.exec(req.path);
          if (!match) return;
          const channelId = match[1];
          let body;
          try {
            body = req.json();
          } catch {
            return;
          }
          if (!body || Array.isArray(body) || typeof body.content !== "string") return;
          const original = body.content;
          const outcome = await processOutgoingRequest(channelId, body, original);
          if (!outcome) return;
          if (outcome.cancel) return false;
          if (outcome.send !== void 0) return { body: { ...body, content: outcome.send } };
          return;
        } catch (error) {
          logWarning(`outgoing translation skipped: ${formatError(error)}`);
          return;
        }
      }
    ));
  }
  function initialize() {
    if (initialized2) return;
    initialized2 = true;
    registerGatewayHooks();
    registerAccessory();
    registerMenus();
    registerComposerButton();
    registerCommands();
    registerOutgoingInterceptor();
    phoenix.onUnload(() => {
      unloaded = true;
      incomingGeneration++;
      closeQuickPanel();
      stopEngine();
      translationStates.clear();
      renderedMessages.clear();
      knownMessages.clear();
      channelToGuild.clear();
      jobTokens.clear();
      preparedDrafts.clear();
      accessory = void 0;
    });
  }
  initialize();
})();
