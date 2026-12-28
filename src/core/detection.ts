/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 ishizora
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Local, offline language-detection heuristics. Pure (no Vencord imports) so it
// can be unit tested directly. The remote LLM classifier lives in utils.ts.

import type { LanguageDecision } from "./types";

export const commonWordSets = {
    english: new Set([
        "a", "about", "actually", "all", "am", "an", "and", "are", "as", "at", "be", "been", "but", "by",
        "can", "did", "do", "for", "from", "get", "go", "going", "good", "got", "had", "has", "have", "he",
        "hello", "hey", "hi", "how", "i", "if", "i'm", "in", "is", "it", "its", "just", "know", "like", "lol",
        "lmao", "me", "my", "need", "not", "of", "ok", "okay", "on", "or", "please", "really", "right", "she",
        "so", "that", "the", "their", "them", "there", "they", "this", "to", "too", "u", "ur", "was", "we",
        "well", "what", "when", "where", "who", "why", "will", "with", "would", "yeah", "yes", "yo", "you", "your"
    ]),
    indonesian: new Set([
        "aja", "aku", "anj", "anjir", "apa", "bang", "banget", "bentar", "biar", "bisa", "bjir", "buat", "cuy",
        "dah", "dan", "dong", "ga", "gak", "gas", "gw", "gue", "gimana", "ini", "itu", "jadi", "jangan", "jir",
        "kalo", "kamu", "kan", "karena", "kayak", "kok", "lah", "lagi", "lu", "mana", "masih", "mau", "ngab",
        "ngga", "nih", "njir", "sama", "sih", "tau", "udah", "wkwk", "wkwkwk", "yang",
        // Common chat abbreviations / shortenings that rarely spell out in full but
        // are unmistakably Indonesian. Without these, texting-style lines like
        // "skrg jd lifestyle" look ambiguous and get skipped under the skip default.
        // (Standalone everyday words are left out on purpose so a lone "beli" stays
        // skipped rather than being padded into "I'm buying".)
        "skrg", "jd", "yg", "dgn", "udh", "blm", "sdh", "tdk", "gpp", "knp", "kenapa", "pdhl", "msh", "mlu",
        "mulu", "doang", "cmn", "cuma", "emg", "emang", "gtu", "gitu", "gini", "bgt", "bkn", "dpt", "hrs",
        "kpn", "krn", "utk", "tp", "jg", "sm", "gausah", "gabisa", "gamau", "gatau", "napa", "pake", "pakai"
    ]),
    spanish: new Set([
        "de", "la", "que", "el", "en", "y", "a", "los", "del", "se", "las", "por", "un", "para", "con", "no",
        "una", "su", "al", "lo", "como", "más", "pero", "sus", "le", "ya", "o", "este", "sí", "porque", "esta",
        "hola", "gracias", "qué", "está", "estoy", "tengo", "quiero"
    ]),
    portuguese: new Set([
        "de", "que", "o", "e", "do", "da", "em", "um", "para", "com", "não", "uma", "os", "no", "se", "na",
        "por", "mais", "as", "dos", "como", "mas", "foi", "ao", "ele", "das", "tem", "olá", "obrigado", "você"
    ]),
    french: new Set([
        "de", "la", "le", "et", "les", "des", "en", "un", "une", "que", "pour", "dans", "pas", "plus", "au",
        "je", "tu", "il", "elle", "nous", "vous", "bonjour", "merci", "quoi", "est", "suis", "avec", "sur"
    ]),
    german: new Set([
        "der", "die", "das", "und", "ist", "nicht", "ich", "du", "wir", "ihr", "sie", "mit", "für", "ein",
        "eine", "den", "dem", "von", "zu", "auf", "es", "wie", "hallo", "danke", "was", "bin", "bist"
    ]),
    turkish: new Set([
        "ve", "bir", "bu", "çok", "için", "ile", "ama", "de", "da", "ben", "sen", "o", "biz", "siz", "merhaba",
        "teşekkürler", "neden", "nasıl", "gibi", "mı", "mi", "mu", "mü"
    ]),
    filipino: new Set([
        "ang", "ng", "sa", "ako", "ikaw", "siya", "kami", "tayo", "kayo", "sila", "hindi", "oo", "salamat",
        "kumusta", "ano", "bakit", "lang", "naman", "pa", "na", "po", "ba"
    ]),
    italian: new Set([
        "di", "che", "e", "il", "la", "un", "una", "per", "con", "non", "sono", "ciao", "grazie", "come",
        "sei", "sto", "ma", "più", "del", "della"
    ])
};

const languageDisplayNames: Record<string, string> = {
    indonesian: "Indonesian",
    spanish: "Spanish",
    portuguese: "Portuguese",
    french: "French",
    german: "German",
    turkish: "Turkish",
    filipino: "Filipino",
    italian: "Italian"
};

export const strongEnglishMarkers = [
    /\b(i'm|you're|we're|they're|don't|can't|won't|didn't|isn't|that's|there's|what's)\b/g,
    /\b(thanks|thank you|please|probably|actually|literally|maybe|gonna|wanna)\b/g,
    // Internet chat slang/abbreviations a native English speaker uses inline. These
    // rarely hit the dictionary, so without them a slangy English line ("cooked asf",
    // "gonna get hacked fs") looks ambiguous and gets needlessly translated.
    /\b(fs|asf|ngl|fr|idk|imo|tbh|rn|bruh|bro|lol|lmao|lmfao|rofl|nvm|yeah|yep|nah|bet|istg|omg|wtf|smh|ikr|af|fyi)\b/g
];

export const strongIndonesianMarkers = [
    /\b(wkwk+|wk+|anj(?:ir)?|bjir|njir|ngab|cuy)\b/g,
    /\b(ga|gak|ngga|banget|bentar|udah|aja|nih|sih|lah|dong|kok|kalo|gimana)\b/g,
    /\b(aku|gue|gw|lu|kamu|yang|buat|bisa|jadi|masih|mau|karena)\b/g,
    // Standalone particles/slang the rows above miss, so short lines like
    // "free kah" or "masok?" read as Indonesian instead of "another language".
    /\b(kah|deh|bg|masok)\b/g
];

export const indonesianAffixes = [
    /(?:^|[^a-z])(ng[a-z]{2,}|ke[a-z]{2,}|se[a-z]{2,}|ber[a-z]{2,}|ter[a-z]{2,}|per[a-z]{2,})(?:$|[^a-z])/g,
    /[a-z]{3,}(?:nya|lah|kah|pun|dong|kok|in)(?:$|[^a-z])/g
];

// Script ranges that short-circuit detection for non-Latin alphabets
// (Cyrillic, Greek, Hebrew/Arabic, Indic, Kana, CJK, Hangul).
const NON_LATIN_RANGE = /[\u0400-\u04FF\u0370-\u03FF\u0590-\u08FF\u0900-\u0D7F\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/;

export function tokenizeWords(text: string) {
    return text.toLowerCase().match(/[a-z']+/g) ?? [];
}

export function stripNoise(text: string) {
    return text
        .replace(/https?:\/\/\S+/g, " ")
        .replace(/<a?:\w+:\d+>/g, " ")
        .replace(/<@!?\d+>/g, " ")
        .replace(/<#[0-9]+>/g, " ")
        .replace(/```[\s\S]*?```/g, " ")
        .replace(/`[^`]*`/g, " ")
        .replace(/:[a-z0-9_+-]+:/gi, " ")
        .replace(/[^\p{L}\p{N}\s'?!.,-]/gu, " ")
        .replace(/\s+/g, " ")
        .trim();
}

// True when the text has at least one letter to translate. Emoji, entity
// placeholders (⟦0⟧), numbers, and punctuation are not letters, so a message
// that is only a custom emoji, mention, or link returns false and can skip the
// model entirely. Run this on the masked text so masked entities don't count.
export function hasTranslatableText(text: string): boolean {
    return /\p{L}/u.test(text);
}

export function getAsciiLetterRatio(text: string) {
    const letters = text.match(/[a-z]/gi) ?? [];
    const nonSpaceChars = text.replace(/\s+/g, "");
    if (!nonSpaceChars.length) return 0;
    return letters.length / nonSpaceChars.length;
}

export function countRegexMatches(text: string, patterns: RegExp[]) {
    let count = 0;
    for (const pattern of patterns) {
        const matches = text.match(pattern);
        if (matches) count += matches.length;
    }
    return count;
}

export function countWordHits(tokens: string[], dictionary: Set<string>) {
    let count = 0;
    for (const token of tokens) {
        if (dictionary.has(token)) count++;
    }
    return count;
}

// Onomatopoeic laughter in any language ("haha", "wkwkwk", "hehe", "xd", "lmao").
const LAUGHTER_RE = /^(?:a*(?:ha|he|hi|hu|wk|kw|ww|hh|ah|eh){2,}a*|x+d+|l+o+l+|lm+f?a+o+|rofl)$/i;

// A token that carries no translatable meaning: laughter, or keyboard mashing
// ("awokwoowkakowaa") recognised by being long but built from very few distinct
// letters. Used to skip messages a weak model would otherwise turn into an
// invented sentence.
export function isNoiseToken(token: string) {
    if (LAUGHTER_RE.test(token)) return true;
    const distinct = new Set(token).size;
    if (token.length >= 6 && distinct <= token.length / 2) return true;
    if (token.length >= 8 && distinct <= 4) return true;
    return false;
}

export function detectLanguage(text: string): { decision: LanguageDecision; confidence: number; } {
    const normalized = stripNoise(text).toLowerCase();
    if (!normalized) return { decision: "ambiguous", confidence: 0 };

    const tokens = tokenizeWords(normalized);
    const hasNonLatin = NON_LATIN_RANGE.test(normalized);

    // Non-Latin scripts produce no [a-z'] tokens, so decide on the script alone.
    // Deciding here avoids an unnecessary remote classification for e.g. Japanese.
    if (!tokens.length) {
        if (hasNonLatin) return { decision: "non-english", confidence: 0.98 };
        return { decision: "ambiguous", confidence: 0 };
    }

    const englishHits = countWordHits(tokens, commonWordSets.english);
    const nonEnglishHits = Object.entries(commonWordSets)
        .filter(([name]) => name !== "english")
        .reduce((sum, [, words]) => sum + countWordHits(tokens, words), 0);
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

    // Pure laughter / keyboard mashing ("wkwkwk", "hahaha", "awokwoowkakowaa") has
    // nothing to translate. Treat it as "already fine" so it is skipped rather than
    // turned into a made-up sentence. (Laughter also trips the Indonesian markers,
    // so this must run before the scoring below.)
    if (tokens.every(isNoiseToken)) {
        return { decision: "english", confidence: 0.8 };
    }

    if (tokens.length <= 2) {
        if (strongIndonesianHits > 0 || nonEnglishHits >= 1) {
            return { decision: "non-english", confidence: 0.8 };
        }
        if (strongEnglishHits > 0 || (englishHits >= 1 && nonEnglishHits === 0)) {
            return { decision: "english", confidence: 0.72 };
        }
        return { decision: "ambiguous", confidence: 0.35 };
    }

    if (strongIndonesianHits >= 2 || (nonEnglishHits >= 2 && nonEnglishRatio >= englishRatio + 0.1)) {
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

    // A clear English signal (contraction or chat slang) with nothing pointing to
    // another language. Slangy English sentences ("indian sites gonna get hacked fs")
    // have a low dictionary-word ratio, so the ratio gates above miss them; this
    // catches them before they fall through to ambiguous and get translated.
    if (strongEnglishHits >= 1 && nonEnglishHits === 0 && strongIndonesianHits === 0 && indonesianAffixHits === 0 && asciiRatio >= 0.6) {
        return { decision: "english", confidence: 0.75 };
    }

    return { decision: "ambiguous", confidence: 0.45 + Math.min(0.2, Math.abs(delta) / 10) };
}

export function isProbablyEnglish(text: string) {
    return detectLanguage(text).decision === "english";
}

// Best-effort human-readable guess of the source language, used only for the
// "(translated from X)" label. Returns undefined when it cannot tell.
export function guessLanguageName(text: string): string | undefined {
    if (/[\u3040-\u30FF]/.test(text)) return "Japanese";
    if (/[\uAC00-\uD7AF]/.test(text)) return "Korean";
    if (/[\u4E00-\u9FFF]/.test(text)) return "Chinese";
    if (/[\u0400-\u04FF]/.test(text)) return "Russian";
    if (/[\u0600-\u06FF]/.test(text)) return "Arabic";
    if (/[\u0E00-\u0E7F]/.test(text)) return "Thai";

    const normalized = stripNoise(text).toLowerCase();
    const tokens = tokenizeWords(normalized);
    if (!tokens.length) return undefined;

    let best: string | undefined;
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

    // Indonesian chat slang/abbreviations ("skrg jd lifestyle", "gw kena iklan")
    // rarely hit the dictionary; fall back to the slang markers so the label reads
    // "Indonesian" instead of "another language".
    if (countRegexMatches(normalized, strongIndonesianMarkers) > 0 || countRegexMatches(normalized, indonesianAffixes) > 0) {
        return "Indonesian";
    }

    return undefined;
}

// True when two strings match once chat noise, case, and trailing punctuation are
// ignored. Used to hide a "translation" that just echoes the original (already in
// the target language), so it never renders an accessory.
export function isEffectivelySame(a: string, b: string) {
    const norm = (s: string) => stripNoise(s).toLowerCase().replace(/[\s.,!?]+$/g, "").trim();
    const na = norm(a);
    return na.length > 0 && na === norm(b);
}
