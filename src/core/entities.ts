/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 ishizora
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Protects Discord entities (mentions, custom emoji, links, code, timestamps)
// from being mangled by the translation model. Each entity is swapped for a
// placeholder the model is told to keep verbatim, then restored afterwards.
// Pure (no Vencord imports) so it is unit-testable.

export interface MaskResult {
    masked: string;
    tokens: string[];
}

// White square brackets (U+27E6/U+27E7) survive translation far better than
// ASCII brackets and almost never appear in normal chat.
const OPEN = "⟦";
const CLOSE = "⟧";

// Order matters: fenced code first (it can contain anything), then inline code,
// links, custom emoji, mentions/channels/roles, timestamps, and finally
// :shortcode: emoji. Patterns are anchored enough to avoid eating prose.
const ENTITY_PATTERNS: RegExp[] = [
    /```[\s\S]*?```/g,            // fenced code block
    /`[^`\n]+`/g,                 // inline code
    /https?:\/\/\S+/g,            // URLs
    /<a?:\w+:\d+>/g,              // custom emoji
    /<@[!&]?\d+>/g,               // user / role mentions
    /<#\d+>/g,                    // channel mentions
    /<t:\d+(?::[tTdDfFR])?>/g,    // unix timestamps
    /:[a-zA-Z0-9_]+:/g            // :shortcode: emoji
];

export const PLACEHOLDER_NOTE =
    `Some tokens are wrapped like ${OPEN}0${CLOSE}, ${OPEN}1${CLOSE} and so on. ` +
    "Keep every such token exactly as-is, untranslated, in a sensible position.";

function placeholder(index: number) {
    return `${OPEN}${index}${CLOSE}`;
}

export function maskEntities(text: string): MaskResult {
    const tokens: string[] = [];
    let masked = text;

    for (const pattern of ENTITY_PATTERNS) {
        masked = masked.replace(pattern, match => {
            const index = tokens.length;
            tokens.push(match);
            return placeholder(index);
        });
    }

    return { masked, tokens };
}

export function restoreEntities(text: string, tokens: string[]): string {
    if (!tokens.length) return text;

    // Tolerate the model adding whitespace inside the brackets (e.g. "⟦ 0 ⟧").
    return text.replace(
        new RegExp(`${OPEN}\\s*(\\d+)\\s*${CLOSE}`, "g"),
        (whole, digits) => {
            const index = Number(digits);
            return index >= 0 && index < tokens.length ? tokens[index] : whole;
        }
    );
}
