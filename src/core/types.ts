/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 ishizora
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Pure shared types. This module intentionally has NO Vencord imports so it can
// be consumed both by the plugin (bundled by Vencord) and by the unit tests.

export type ProviderId = "auto" | "openai" | "groq" | "openrouter" | "gemini" | "deepseek" | "custom" | "none";
export type ConcreteProvider = Exclude<ProviderId, "auto" | "none">;
export type ToggleStateMap = Record<string, boolean>;
export type LanguageDecision = "english" | "non-english" | "ambiguous";

export interface TranslationValue {
    sourceLanguage: string;
    text: string;
}

// One entry in the round-robin API key pool. provider may be "auto" (inferred
// from the key) or "custom"; endpoint/model are optional (defaulted per provider).
export interface ApiAccount {
    id: string;
    label: string;
    provider: ProviderId;
    endpoint: string;
    apiKey: string;
    model: string;
}
