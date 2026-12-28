/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 ishizora
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Provider-resolution helpers (endpoints, models, response parsing). Pure (no
// Vencord imports) so it is unit-testable. Stateful orchestration is in utils.ts.

import type { ConcreteProvider, ProviderId } from "./types";

export type RequestMode = "auto" | "manual";
export type RequestPurpose = "translation" | "detection";

type ChatCompletionResponse = {
    choices?: Array<{ message?: { content?: string; }; }>;
    error?: { message?: string; };
};

type GeminiResponse = {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string; }>; }; }>;
    error?: { message?: string; };
};

export interface AttemptModelsConfig {
    model: string;
    manualModel: string;
    detectionModel: string;
    sameProviderFallbackModel: string;
}

export const DEFAULT_ENDPOINTS: Record<ConcreteProvider, string> = {
    openai: "https://api.openai.com/v1/chat/completions",
    groq: "https://api.groq.com/openai/v1/chat/completions",
    openrouter: "https://openrouter.ai/api/v1/chat/completions",
    gemini: "https://generativelanguage.googleapis.com/v1beta/models",
    deepseek: "https://api.deepseek.com/v1/chat/completions",
    custom: ""
};

export const DEFAULT_MODELS: Record<ConcreteProvider, { auto: string; manual: string; detection: string; }> = {
    openai: { auto: "gpt-6-luna", manual: "gpt-6.1-terra", detection: "gpt-6-luna" },
    groq: { auto: "openai/gpt-oss-120b", manual: "openai/gpt-oss-120b", detection: "openai/gpt-oss-20b" },
    openrouter: { auto: "openai/gpt-6-luna", manual: "openai/gpt-6.1-terra", detection: "openai/gpt-6-luna" },
    gemini: { auto: "gemini-3.5-flash-lite", manual: "gemini-3.8-flash", detection: "gemini-3.1-flash-lite" },
    deepseek: { auto: "deepseek-flash", manual: "deepseek-v4-pro", detection: "deepseek-flash" },
    custom: { auto: "", manual: "", detection: "" }
};

export function inferProvider(apiKey: string, endpoint: string, explicitProvider?: ProviderId): ConcreteProvider | null {
    if (explicitProvider && explicitProvider !== "auto" && explicitProvider !== "none") {
        return explicitProvider;
    }

    const normalizedKey = apiKey.trim();
    const normalizedEndpoint = endpoint.trim().toLowerCase();

    // DeepSeek keys also start with "sk-", so the endpoint (or an explicit pick,
    // handled above) is what distinguishes it from OpenAI. Check it before prefixes.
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

export function getProviderDefault(provider: ConcreteProvider, kind: "auto" | "manual" | "detection") {
    return DEFAULT_MODELS[provider][kind];
}

export function getResolvedEndpoint(provider: ConcreteProvider, endpoint: string, model: string, apiKey: string) {
    const trimmedEndpoint = endpoint.trim();
    if (provider === "gemini") {
        // Ignore an endpoint that is actually another provider's default URL (a stale
        // value left after switching to Gemini) so the real Gemini URL is built
        // instead of sending Gemini requests to e.g. Groq.
        const isGeminiModelsEndpoint = trimmedEndpoint === DEFAULT_ENDPOINTS.gemini
            || trimmedEndpoint === `${DEFAULT_ENDPOINTS.gemini}/`;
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

export function getModelsEndpoint(provider: ConcreteProvider, endpoint: string) {
    if (provider === "gemini") {
        return endpoint.trim() || `${DEFAULT_ENDPOINTS.gemini}/`;
    }

    const resolved = endpoint.trim() || DEFAULT_ENDPOINTS[provider];
    return resolved.replace(/\/chat\/completions\/?$/i, "/models");
}

export function parseModelsResponse(provider: ConcreteProvider, data: string): Array<{ label: string; value: string; }> {
    let json: any;
    try {
        json = JSON.parse(data);
    } catch {
        return [];
    }

    if (provider === "gemini") {
        return (json.models ?? [])
            .filter((model: any) => model?.name && (!model.supportedGenerationMethods || model.supportedGenerationMethods.includes("generateContent")))
            .map((model: any) => {
                const value = String(model.name).replace(/^models\//, "");
                return { label: model.displayName ? `${model.displayName} (${value})` : value, value };
            });
    }

    return (json.data ?? [])
        .map((model: any) => String(model?.id ?? ""))
        .filter(Boolean)
        .map((value: string) => ({ label: value, value }));
}

export function getAttemptModels(config: AttemptModelsConfig, purpose: RequestPurpose, mode: RequestMode) {
    const models = [
        purpose === "detection"
            ? config.detectionModel
            : mode === "manual"
                ? (config.manualModel || config.model)
                : config.model,
        purpose === "detection" ? config.model : config.sameProviderFallbackModel
    ].filter(Boolean);

    return Array.from(new Set(models));
}

export function parseResponseText(provider: ConcreteProvider, data: string): { text?: string; error?: string; } {
    let json: ChatCompletionResponse | GeminiResponse;
    try {
        json = JSON.parse(data);
    } catch {
        // Non-JSON body (HTML error page, gateway timeout, etc.). Let the caller
        // fall back to the HTTP status instead of throwing a JSON parse error.
        return {};
    }

    if (provider === "gemini") {
        const gemini = json as GeminiResponse;
        return {
            text: gemini.candidates?.[0]?.content?.parts?.map(part => part?.text ?? "").join("").trim(),
            error: gemini.error?.message
        };
    }

    const chat = json as ChatCompletionResponse;
    return {
        text: chat.choices?.[0]?.message?.content?.trim(),
        error: chat.error?.message
    };
}

// Quote pairs a model might wrap the whole translation in. Open/close differ for
// the directional ones so an internal straight quote is left untouched.
const WRAPPING_QUOTES: Array<[string, string]> = [
    ['"', '"'],
    ["'", "'"],
    ["“", "”"], // “ ”
    ["‘", "’"], // ‘ ’
    ["«", "»"], // « »
    ["「", "」"], // 「 」
    ["『", "』"] // 『 』
];

// Even when told not to, weak models wrap the translation in quotes or prefix it
// with a label ("Translation: ..."). Strip a single leading label and one matched
// wrapping quote pair. Conservative: only removes a pair when the whole string is
// wrapped, so an internal quote (he said "hi") is preserved.
export function sanitizeTranslationOutput(text: string): string {
    let out = text.trim();

    // A model occasionally echoes the [MESSAGE TO TRANSLATE] / [END MESSAGE] fence
    // from the prompt; strip those markers wherever they land.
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

// Turns a raw (already secret-redacted) provider error into a short, plain-language
// hint that names the problem and a next step. Falls back to the capped raw text
// when nothing matches, so detail is never lost.
export function friendlyTranslationError(raw: string): string {
    const text = raw.trim();
    if (!text || /^translation failed\.?$/i.test(text)) return "Translation failed.";

    const lower = text.toLowerCase();
    const has = (re: RegExp) => re.test(lower);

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

// Some OpenAI reasoning models (o-series, gpt-5*) reject an explicit temperature.
export function modelRejectsTemperature(model: string) {
    // Match both bare OpenAI IDs and OpenRouter-style provider/model IDs.
    const leaf = model.trim().toLowerCase().split("/").pop() ?? "";
    return /^(o\d|gpt-5|gpt-6|gpt-oss)/i.test(leaf);
}

// Strips secrets out of strings that may be surfaced to the user (error toasts).
// Covers the literal API key, `Bearer <key>`, and `key=<value>` query params.
export function redactSecret(input: string, apiKey?: string) {
    let out = input;
    if (apiKey && apiKey.trim()) {
        out = out.split(apiKey.trim()).join("***");
    }
    out = out.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer ***");
    out = out.replace(/([?&]key=)[^&\s"']+/gi, "$1***");
    return out;
}
