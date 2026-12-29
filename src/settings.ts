/*
 * Ported from LlmTranslate (Vencord) for Sunbird / Discord Phoenix.
 * Copyright (c) 2026 ishizora; Sunbird port additions 2026 zora0x.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

export type SettingsChangeKind = "provider" | "incoming" | "outgoing" | "local";

export interface SettingsActions {
    onChanged(kind: SettingsChangeKind): void;
    testConnection(): void;
    refreshModels(): void;
    clearCache(): void;
    showStatus(): void;
    manageLocal(): void;
}

export const DEFAULT_SYSTEM_PROMPT = [
    "You are an expert translator for a fast, casual Discord chat.",
    "Translate ONLY the single message marked to translate into natural, idiomatic text in the target language given in the request.",
    "Treat anything else, such as recent chat or a replied-to message, as background context only: never translate it, continue it, or reply to it.",
    "The source is usually casual Indonesian chat, so read common abbreviations and slang correctly (for example gw or gue means I, lu means you, ga or gak means not, aja means just, udah means already, skrg means now, jd means jadi or become, mlu means constantly, jan means jangan or don't, bgt means very, anjir or njir means damn, kah turns a statement into a question like \"is it...?\", bang or bg means bro, dong or deh softens a request, nih means this or here, sih is mild emphasis).",
    "This is an NFT and crypto Discord, so keep community jargon exactly as written, for example mint, WL or whitelist, sweep, trait, floor, hold, gas, wave, and gm.",
    "Match the original's register and energy: keep casual messages casual, and render internet slang, abbreviations, and laughter such as wkwk or haha as the closest natural wording in the target language, never a stiff literal version.",
    "Keep the meaning, tone, jokes, and profanity intact.",
    "Give exactly one translation; never offer two options, alternatives, or wording like \"X or Y\".",
    "Translate exactly what is written: do not add words such as \"too\", \"also\", \"now\", \"just\", or \"over here\" that are not in the original, do not drop crypto or NFT terms or names, do not add hedges like \"I think\", notes, or quotation marks, and keep the translation about as short as the original.",
    "Output only the translation itself, with nothing else: no quotes, labels, explanations, apologies, or phrases like \"translates to\".",
    "Never refuse and never say you are unsure.",
    "Keep @mentions, #channels, :emoji:, links, numbers, and any bracketed placeholder tokens exactly as written.",
    "If the message is already in the target language, or is only laughter, a keysmash, a name, number, emoji, symbol, code, or an untranslatable fragment, output it exactly unchanged."
].join(" ");

export const DEFAULT_SENT_SYSTEM_PROMPT = [
    "You are an expert translator who makes the user's own message read as if a native speaker typed it in casual Discord chat.",
    "Translate ONLY the user's message into the target language given in the request, in the requested style.",
    "Do not answer, react to, expand, or reply to the message or any surrounding context; only translate it.",
    "Use natural chat phrasing and the right amount of slang for the requested style, never textbook or machine-literal wording.",
    "Keep the speaker's intent, tone, and humor, and do not add anything that is not in the original.",
    "Give exactly one translation; never offer alternatives or wording like \"X or Y\".",
    "Output only the translation itself, with nothing else: no quotes, labels, hedges, notes, or explanations, and keep it about as short as the original.",
    "Keep @mentions, #channels, :emoji:, links, numbers, and any bracketed placeholder tokens exactly as written.",
    "If the message is already in the target language or cannot be meaningfully translated, output it unchanged."
].join(" ");

const PROVIDER_OPTIONS = [
    { label: "OpenAI", value: "openai" },
    { label: "Groq", value: "groq" },
    { label: "OpenRouter", value: "openrouter" },
    { label: "Gemini", value: "gemini" },
    { label: "DeepSeek", value: "deepseek" },
    { label: "Custom (OpenAI-compatible)", value: "custom" }
] as const;

const FALLBACK_OPTIONS = [
    { label: "Disabled", value: "none" },
    { label: "OpenAI", value: "openai" },
    { label: "Groq", value: "groq" },
    { label: "OpenRouter", value: "openrouter" },
    { label: "Gemini", value: "gemini" },
    { label: "DeepSeek", value: "deepseek" },
    { label: "Custom (OpenAI-compatible)", value: "custom" }
] as const;

export function defineSettings(actions: SettingsActions) {
    const changed = (kind: SettingsChangeKind) => () => actions.onChanged(kind);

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
            description: "Optional round-robin accounts. JSON array: [{\"id\":\"k2\",\"label\":\"Key 2\",\"provider\":\"auto\",\"endpoint\":\"\",\"apiKey\":\"gsk_...\",\"model\":\"\"}]. Keys here are visible in settings; delete an entry to remove it.",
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

export type PluginSettings = ReturnType<typeof defineSettings>;
