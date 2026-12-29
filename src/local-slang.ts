/*
 * Tiny built-in slang/abbreviation clean-up for the TinyTranslate route.
 * These are deliberately short, literal chat expressions that TinyTranslate
 * mistranslated in local tests. This is not a bilingual dictionary: it turns
 * a handful of Indonesian crypto/Discord idioms into standard Indonesian so
 * the 45 MiB translation model produces a better English sentence.
 */

const LOCAL_SLANG_RULES: Array<[RegExp, string]> = [
    [/\bgas\s+tipis(?:\s*-\s*|\s*)tipis\b/gi, "pelan-pelan saja"],
    [/\bgas\s+tipis2\b/gi, "pelan-pelan saja"],
    [/\bgas\s+terus\s+(?:sampe|sampai)\s+moon\b/gi, "teruskan sampai moon"],
    [/\bdah\s+dulu\b/gi, "sampai jumpa"],
    [/\bmau\s+bobok\b/gi, "mau tidur"],
    [/\bbaru\s+aja\s+mint\s+dapet\s+rare\b/gi, "baru saja mint dan dapat rare"]
];

export function normalizeLocalSlang(text: string): string {
    let out = text;
    for (const [pattern, replacement] of LOCAL_SLANG_RULES) out = out.replace(pattern, replacement);
    return out;
}
