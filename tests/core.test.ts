import assert from "node:assert/strict";
import test from "node:test";

import { buildTranslationCacheKey, isExpired, pickKeysToTrim } from "../src/core/cache";
import { createCooldownGate } from "../src/core/cooldown";
import { detectLanguage, guessLanguageName, hasTranslatableText, isEffectivelySame, stripNoise } from "../src/core/detection";
import { maskEntities, restoreEntities } from "../src/core/entities";
import { isTranslationEnabled, shouldPreviewOutgoing } from "../src/core/gating";
import { createLimiter } from "../src/core/limiter";
import { rotate } from "../src/core/pool";
import { buildUserContent, MSG_CLOSE, MSG_OPEN } from "../src/core/prompts";
import { encodeBase64, localLanguageSize } from "../src/local-engine";
import { LOCAL_LANGUAGES, TT_PACK_SIZES, resolveLanguageCode } from "../src/local-packs";
import { normalizeLocalSlang } from "../src/local-slang";
import {
    friendlyTranslationError,
    getResolvedEndpoint,
    inferProvider,
    modelRejectsTemperature,
    parseModelsResponse,
    parseResponseText,
    redactSecret,
    sanitizeTranslationOutput
} from "../src/core/providers";

test("local detector recognises Indonesian and English chat", () => {
    assert.equal(detectLanguage("gw gak bisa buka aplikasi ini bg").decision, "non-english");
    assert.equal(detectLanguage("I can't open this application, bro").decision, "english");
    assert.equal(guessLanguageName("gw gak bisa buka ini"), "Indonesian");
    assert.equal(detectLanguage("wkwkwk").decision, "english");
    assert.equal(hasTranslatableText(stripNoise("https://example.com <@123> 😂")), false);
});

test("entity masking restores Discord syntax", () => {
    const source = "Halo <@123> cek ```code here``` dan https://example.com <:party:42> <t:1700000000:R>";
    const { masked, tokens } = maskEntities(source);
    assert.equal(tokens.length, 5);
    assert.ok(!masked.includes("<@123>"));
    assert.equal(restoreEntities(masked, tokens), source);
    assert.equal(restoreEntities(masked.replace("⟦0⟧", "⟦ 0 ⟧"), tokens), source);
});

test("provider helpers cover endpoints, parsing, and secret redaction", () => {
    assert.equal(inferProvider("sk-test", "", "deepseek"), "deepseek");
    assert.equal(inferProvider("gsk_abc", ""), "groq");
    assert.equal(inferProvider("sk-or-v1-abc", ""), "openrouter");
    assert.equal(inferProvider("AIzaAbc", ""), "gemini");
    assert.equal(
        getResolvedEndpoint("gemini", "", "gemini-2.5-flash", "AIza key"),
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=AIza%20key"
    );
    assert.deepEqual(
        parseModelsResponse("gemini", JSON.stringify({ models: [{ name: "models/gemini-x", displayName: "Gemini X", supportedGenerationMethods: ["generateContent"] }] })),
        [{ label: "Gemini X (gemini-x)", value: "gemini-x" }]
    );
    assert.equal(parseResponseText("openai", JSON.stringify({ choices: [{ message: { content: " hello " } }] })).text, "hello");
    assert.match(friendlyTranslationError("HTTP 401 invalid_api_key"), /API key was rejected/);
    assert.equal(redactSecret("Bearer abc.def?key=secret & key=other", "abc.def?key=secret"), "Bearer *** & key=other");
    assert.equal(redactSecret("https://x.test/?key=other&a=1"), "https://x.test/?key=***&a=1");
    assert.equal(modelRejectsTemperature("o3-mini"), true);
    assert.equal(modelRejectsTemperature("openai/gpt-6-luna"), true);
    assert.equal(modelRejectsTemperature("openai/gpt-oss-120b"), true);
    assert.equal(modelRejectsTemperature("gpt-4.1-mini"), false);
    assert.equal(sanitizeTranslationOutput("Translation: \"hello\""), "hello");
    assert.equal(sanitizeTranslationOutput("[MESSAGE TO TRANSLATE] hi [END MESSAGE]"), "hi");
});

test("prompts fence the only translatable message", () => {
    const out = buildUserContent({ kind: "received", target: "English", source: "Indonesian", recentConversation: "other: halo", message: "apa kabar" });
    assert.ok(out.includes("Target language: English"));
    assert.ok(out.includes("Source language: Indonesian"));
    assert.ok(out.includes(MSG_OPEN));
    assert.ok(out.endsWith(`${MSG_CLOSE}`));
    assert.ok(out.indexOf("other: halo") < out.indexOf(MSG_OPEN));
    const sent = buildUserContent({ kind: "sent", target: "Indonesian", style: "slangy", message: "hello" });
    assert.ok(sent.includes("internet slang"));
});

test("cache keys, TTL, eviction, scope precedence and preview gating", () => {
    const a = buildTranslationCacheKey({ kind: "received", target: "English", id: "m1", editedTimestamp: null, content: "hai" });
    const b = buildTranslationCacheKey({ kind: "received", target: "Japanese", id: "m1", editedTimestamp: null, content: "hai" });
    assert.notEqual(a, b);
    assert.match(buildTranslationCacheKey({ kind: "sent", target: "English", style: "formal", content: "hai" }), /^sent:English:formal:/);
    assert.equal(isExpired(0, 100, 50), true);
    assert.equal(isExpired(0, 40, 50), false);
    assert.deepEqual(pickKeysToTrim([["a", { timestamp: 1 }], ["b", { timestamp: 3 }], ["c", { timestamp: 2 }]], 2), ["a"]);

    assert.equal(isTranslationEnabled({ g: true }, { c: false }, "g", "c"), false);
    assert.equal(isTranslationEnabled({ g: false }, { c: true }, "g", "c"), true);
    assert.equal(isTranslationEnabled({ g: true }, {}, "g", "c"), true);
    assert.equal(isTranslationEnabled({}, {}, "g", "c"), false);

    assert.equal(shouldPreviewOutgoing({ translatedLength: 10, threshold: 100, detectionDecision: "non-english", previewAmbiguous: false, previewLong: true }), false);
    assert.equal(shouldPreviewOutgoing({ translatedLength: 100, threshold: 100, detectionDecision: "non-english", previewAmbiguous: false, previewLong: true }), true);
    assert.equal(shouldPreviewOutgoing({ translatedLength: 1, threshold: 100, detectionDecision: "ambiguous", previewAmbiguous: true, previewLong: false }), true);
});

test("round-robin, limiter, cooldown, and same-text filtering", async () => {
    assert.deepEqual(rotate([1, 2, 3], 1), [2, 3, 1]);
    assert.deepEqual(rotate([1, 2, 3], -1), [3, 1, 2]);
    const gate = createCooldownGate();
    gate.set("k", 20);
    gate.set("k", 10);
    assert.equal(gate.openAt("k"), 20);

    let active = 0;
    let peak = 0;
    const run = createLimiter(2);
    await Promise.all([1, 2, 3, 4].map(async n => {
        await run(async () => {
            active++;
            peak = Math.max(peak, active);
            await new Promise(resolve => setTimeout(resolve, 5));
            active--;
            return n;
        });
    }));
    assert.equal(peak, 2);
    assert.equal(isEffectivelySame("Halo, apa kabar!!", "halo, apa kabar?"), true);
});

test("local slang cleanup is narrow and leaves ordinary Indonesian alone", () => {
    assert.equal(normalizeLocalSlang("gw mah cuma bisa gas tipis-tipis"), "gw mah cuma bisa pelan-pelan saja");
    assert.equal(normalizeLocalSlang("gas terus sampe moon"), "teruskan sampai moon");
    assert.equal(normalizeLocalSlang("dah dulu ya, mau bobok"), "sampai jumpa ya, mau tidur");
    assert.equal(normalizeLocalSlang("gg baru aja mint dapet rare"), "gg baru saja mint dan dapat rare");
    assert.equal(normalizeLocalSlang("halo semua apa kabar?"), "halo semua apa kabar?");
});

test("pack chunk base64 matches Node Buffer across chunk boundaries", () => {
    for (const length of [0, 1, 2, 3, 4, 100, 24575, 24576, 24577, 50000]) {
        const bytes = new Uint8Array(length).map((_, index) => (index * 37 + 11) & 255);
        assert.equal(encodeBase64(bytes), Buffer.from(bytes).toString("base64"), `length ${length}`);
    }
});

test("TinyTranslate language manifest resolves codes, names and sizes", () => {
    assert.equal(LOCAL_LANGUAGES.length, 82);
    assert.equal(resolveLanguageCode("English"), "en");
    assert.equal(resolveLanguageCode("Indonesian"), "id");
    assert.equal(resolveLanguageCode("Bahasa Indonesia"), "id");
    assert.equal(resolveLanguageCode("Japanese"), "ja");
    assert.equal(resolveLanguageCode("日本語 (Japanese)"), "ja");
    assert.equal(resolveLanguageCode("auto"), undefined);
    assert.equal(resolveLanguageCode("Klingon"), undefined);
    assert.equal(TT_PACK_SIZES["core.ttpack.gz"], 25417297);
    assert.equal(localLanguageSize("id"), 17781491);
    assert.equal(localLanguageSize("en"), 17904658);
});
