/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 ishizora
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Pure cache helpers (no Vencord imports). The stateful Map/localStorage layer
// lives in utils.ts and calls into these.

export const CACHE_STORAGE_KEY = "vc-llm-translate-cache-v2";
export const CACHE_MAX_ENTRIES = 2000;
export const CACHE_TTL_MS = 1000 * 60 * 60 * 24 * 14;

export interface TranslationCacheKeyParts {
    kind: "received" | "sent";
    target: string;
    style?: string;
    id?: string | number | null;
    editedTimestamp?: string | number | null;
    content: string;
}

// IMPORTANT: the key includes the target language (and, for outgoing messages,
// the style) so changing the target/style does not return a stale translation
// in the wrong language. Bumping CACHE_STORAGE_KEY also drops the old v1 cache
// that was keyed on content alone.
export function buildTranslationCacheKey(parts: TranslationCacheKeyParts): string {
    return [
        parts.kind,
        parts.target || "-",
        parts.kind === "sent" ? (parts.style || "-") : "-",
        parts.id ?? "text",
        parts.editedTimestamp ?? "never",
        parts.content
    ].join(":");
}

export function isExpired(timestamp: number, now: number, ttl: number = CACHE_TTL_MS) {
    return now - timestamp > ttl;
}

// Returns the keys that should be evicted (oldest first) to keep within max.
export function pickKeysToTrim(
    entries: Array<[string, { timestamp: number; }]>,
    max: number = CACHE_MAX_ENTRIES
): string[] {
    if (entries.length <= max) return [];

    return entries
        .slice()
        .sort((a, b) => a[1].timestamp - b[1].timestamp)
        .slice(0, entries.length - max)
        .map(([key]) => key);
}
