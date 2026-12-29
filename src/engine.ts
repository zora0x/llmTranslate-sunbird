/*
 * Provider orchestration and persistence for LLM Translate on Sunbird.
 * Ported from LlmTranslate (Vencord), Copyright (c) 2026 ishizora.
 * Sunbird adapter additions Copyright 2026 zora0x.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { buildTranslationCacheKey, CACHE_MAX_ENTRIES, CACHE_TTL_MS, isExpired, pickKeysToTrim } from "./core/cache";
import { createCooldownGate } from "./core/cooldown";
import { detectLanguage, guessLanguageName, hasTranslatableText, stripNoise, tokenizeWords } from "./core/detection";
import { maskEntities, PLACEHOLDER_NOTE, restoreEntities } from "./core/entities";
import { createLimiter } from "./core/limiter";
import { rotate } from "./core/pool";
import { buildUserContent } from "./core/prompts";
import {
    getAttemptModels,
    getModelsEndpoint,
    getProviderDefault,
    getResolvedEndpoint,
    inferProvider,
    modelRejectsTemperature,
    parseModelsResponse,
    parseResponseText,
    redactSecret,
    sanitizeTranslationOutput,
    type RequestMode,
    type RequestPurpose
} from "./core/providers";
import type { ApiAccount, ConcreteProvider, LanguageDecision, ProviderId, TranslationValue } from "./core/types";
import { localEngineError, translateLocal } from "./local-engine";
import { resolveLanguageCode } from "./local-packs";
import { normalizeLocalSlang } from "./local-slang";
import { getMessageContent, type MessageLike } from "./message";
import { current } from "./settings-store";

const REQUEST_TIMEOUT_MS = 30000;
const MODEL_LIST_TIMEOUT_MS = 15000;
const LANGUAGE_CACHE_MAX = 1000;
const MAX_CONCURRENT_REQUESTS = 4;
const MAX_BACKOFF_MS = 5000;
const DEFAULT_COOLDOWN_MS = 20000;
const MAX_GATE_WAIT_MS = 30000;
const MODEL_LIST_CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_STORAGE_KEY = "llmTranslate.cache.v1";
const MODELS_STORAGE_KEY = "llmTranslate.models.v1";
const MAX_RECENT_PER_CHANNEL = 24;

const requestLimiter = createLimiter(MAX_CONCURRENT_REQUESTS);
const cooldownGate = createCooldownGate();

let translationCache = new Map<string, TranslationCacheRecord>();
let inflightTranslations = new Map<string, Promise<TranslationValue>>();
let languageDecisionCache = new Map<string, LanguageDecision>();
let inflightLanguageDetections = new Map<string, Promise<LanguageDecision>>();
let modelListRecords = new Map<string, ModelListCacheRecord>();
let inflightModelLists = new Map<string, Promise<ModelListRecord[]>>();
let recentMessages = new Map<string, MessageLike[]>();
let lastResolvedProvider: ConcreteProvider | null = null;
let lastFallbackResolvedProvider: ConcreteProvider | null = null;
let lastRateLimitProvider: string | null = null;
let lastRateLimitAt: number | null = null;
let lastModelError: string | null = null;
let configError: string | null = null;
let initialized = false;
let stopped = false;
let cacheSaveToken = 0;
let cacheEpoch = 0;

export interface ModelListRecord {
    label: string;
    value: string;
}

interface TranslationCacheRecord {
    value: TranslationValue;
    timestamp: number;
}

interface PersistedTranslationCacheEntry {
    key: string;
    value: TranslationValue;
    timestamp: number;
}

interface PersistedModelList {
    provider: string;
    endpoint: string;
    keyTail: string;
    fetchedAt: number;
    models: ModelListRecord[];
}

interface ModelListCacheRecord {
    models: ModelListRecord[];
    fetchedAt: number;
}

interface ProviderConfig {
    provider: ConcreteProvider;
    endpoint: string;
    endpointSetting: string;
    apiKey: string;
    model: string;
    manualModel: string;
    detectionModel: string;
    sameProviderFallbackModel: string;
}

interface RequestContext {
    referencedText?: string;
    recentConversation?: string;
}

class RateLimitError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "RateLimitError";
    }
}

function logDebug(message: string) {
    try {
        phoenix.log.debug(message);
    } catch {}
}

function sleep(ms: number) {
    return phoenix.sleep(Math.max(0, Math.min(ms, 60 * 60 * 1000)));
}

export function initEngine() {
    if (initialized) return;
    initialized = true;
    stopped = false;
    loadPersistentTranslationCache();
    loadPersistentModelList();
}

export function stopEngine() {
    stopped = true;
    flushPersistentCache();
}

export function getTargetLanguage(kind: "received" | "sent"): string {
    const settings = current();
    const raw = kind === "sent" ? settings.sentOutput : settings.receivedOutput;
    return raw.trim() || (kind === "sent" ? "Indonesian" : "English");
}

export function getSourceLanguage(kind: "received" | "sent"): string {
    const settings = current();
    return ((kind === "sent" ? settings.sentInput : settings.receivedInput).trim() || "auto");
}

export function isEnglishTarget(kind: "received" | "sent"): boolean {
    const target = getTargetLanguage(kind).toLowerCase().replace(/[\s_-]+/g, " ").trim();
    return target === "en" || target === "eng" || target === "english" || target.startsWith("english ") || target.startsWith("en ");
}

function buildProviderHeaders(provider: ConcreteProvider, apiKey: string) {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (apiKey) headers.Authorization = "Bearer " + apiKey;
    if (provider === "gemini" && apiKey) headers["x-goog-api-key"] = apiKey;
    if (provider === "openrouter") {
        headers["HTTP-Referer"] = "https://github.com/zora0x/llmTranslate-sunbird";
        headers["X-Title"] = "Sunbird LLM Translate";
    }
    return headers;
}

function buildOpenAiCompatibleHeaders(provider: ConcreteProvider, apiKey: string) {
    const headers: Record<string, string> = {
        Authorization: "Bearer " + (apiKey || "sk-local"),
        "Content-Type": "application/json"
    };
    if (provider === "openrouter") {
        headers["HTTP-Referer"] = "https://github.com/zora0x/llmTranslate-sunbird";
        headers["X-Title"] = "Sunbird LLM Translate";
    }
    return headers;
}

function parseApiAccounts(): ApiAccount[] {
    const settings = current();
    const raw = (settings.apiAccountsJson || "").trim();
    configError = null;
    if (!raw) return [];

    try {
        const parsed: unknown = JSON.parse(raw);
        if (!Array.isArray(parsed)) throw new Error("Key pool must be a JSON array");
        const accounts: ApiAccount[] = [];
        for (let i = 0; i < parsed.length; i++) {
            const item = parsed[i] as Record<string, unknown> | null;
            if (!item || typeof item !== "object") continue;
            const providerValue = String(item.provider ?? "auto");
            if (!["auto", "openai", "groq", "openrouter", "gemini", "deepseek", "custom"].includes(providerValue)) {
                continue;
            }
            accounts.push({
                id: String(item.id ?? `account-${i + 1}`),
                label: String(item.label ?? `Key ${i + 1}`),
                provider: providerValue as ProviderId,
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

export function getConfigError() {
    return configError;
}

function resolveProviderConfig(scope: "primary" | "fallback"): ProviderConfig | null {
    const settings = current();
    const isPrimary = scope === "primary";
    const providerSetting = (isPrimary ? settings.provider : settings.fallbackProvider) as ProviderId;
    const apiKey = (isPrimary ? settings.apiKey : settings.fallbackApiKey).trim();
    const endpointSetting = isPrimary ? settings.endpoint : settings.fallbackEndpoint;

    if (!isPrimary && providerSetting === "none") return null;
    if (providerSetting === "auto" || providerSetting === "none") return null;
    const provider = inferProvider("", endpointSetting, providerSetting);
    if (!provider) return null;

    if (provider === "custom") {
        if (!endpointSetting.trim()) return null;
    } else if (!apiKey) {
        return null;
    }

    const autoModel = (isPrimary ? settings.model : settings.fallbackProviderModel).trim() || getProviderDefault(provider, "auto");
    const manualModel = (isPrimary ? settings.manualModel : settings.fallbackProviderModel).trim() || getProviderDefault(provider, "manual");
    const detectionModel = (isPrimary ? settings.detectionModel : settings.fallbackProviderDetectionModel).trim() || getProviderDefault(provider, "detection");
    const sameProviderFallbackModel = isPrimary ? settings.fallbackModel.trim() : "";
    const endpoint = getResolvedEndpoint(provider, endpointSetting, autoModel, apiKey);

    if (isPrimary) lastResolvedProvider = provider;
    else lastFallbackResolvedProvider = provider;

    return { provider, endpoint, endpointSetting, apiKey, model: autoModel, manualModel, detectionModel, sameProviderFallbackModel };
}

function resolveAccountConfig(account: ApiAccount): ProviderConfig | null {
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

export function getEffectiveProvider(scope: "primary" | "fallback"): ConcreteProvider | null {
    return resolveProviderConfig(scope)?.provider ?? null;
}

export function isProviderConfigured(): boolean {
    return resolveProviderConfig("primary") !== null || parseApiAccounts().some(account => resolveAccountConfig(account) !== null);
}

interface LocalRoute {
    src: string;
    tgt: string;
}

function detectLocalSourceCode(text: string): string | undefined {
    const guessed = guessLanguageName(text);
    if (guessed) {
        const code = resolveLanguageCode(guessed);
        if (code) return code;
    }
    return detectLanguage(text).decision === "english" ? "en" : undefined;
}

function localRouteFor(kind: "received" | "sent", text: string): LocalRoute | undefined {
    const settings = current();
    if (!settings.localTinyTranslate) return undefined;
    if (!hasTranslatableText(text)) return undefined;
    const tgt = resolveLanguageCode(getTargetLanguage(kind));
    if (!tgt) return undefined;
    const source = getSourceLanguage(kind);
    const src = source.trim().toLowerCase() !== "auto" ? resolveLanguageCode(source) : detectLocalSourceCode(text);
    if (!src || src === tgt) return undefined;
    return { src, tgt };
}

/** Whether a message has any engine that can translate it: a remote provider or a local language pair. */
export function canTranslateContent(kind: "received" | "sent", text: string): boolean {
    return isProviderConfigured() || localRouteFor(kind, text) !== undefined;
}

export function getModelForMode(mode: RequestMode): string {
    const config = resolveProviderConfig("primary");
    if (!config) return "";
    return mode === "manual" ? (config.manualModel || config.model) : config.model;
}

function buildRequestPayload(
    config: ProviderConfig,
    purpose: RequestPurpose,
    model: string,
    systemPrompt: string,
    userContent: string,
    temperature: number
): { endpoint: string; headers: Record<string, string>; payload: string; } {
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

    const body: Record<string, unknown> = {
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

interface RawFetchResult {
    status: number;
    data: string;
}

async function rawFetch(url: string, init: Phoenix.FetchInit, timeoutMs: number): Promise<RawFetchResult> {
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

function gateKey(config: ProviderConfig) {
    return config.apiKey ? `${config.provider}:${config.apiKey.slice(-6)}` : `${config.provider}:${config.endpointSetting}`;
}

async function executeProviderRequest(
    config: ProviderConfig,
    purpose: RequestPurpose,
    model: string,
    systemPrompt: string,
    userContent: string,
    temperature: number,
    priority = false
): Promise<string> {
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

let poolCursor = 0;

function getProviderAttempts(purpose: RequestPurpose, mode: RequestMode) {
    const primary = resolveProviderConfig("primary");
    const accounts = parseApiAccounts().map(resolveAccountConfig).filter((config): config is ProviderConfig => config !== null);
    const pool = [primary, ...accounts].filter((config): config is ProviderConfig => config !== null);
    const attempts: Array<{ config: ProviderConfig; model: string; }> = [];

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
        const entries: PersistedTranslationCacheEntry[] = Array.from(translationCache.entries())
            .map(([key, record]) => ({ key, value: record.value, timestamp: record.timestamp }))
            .sort((a, b) => b.timestamp - a.timestamp)
            .slice(0, CACHE_MAX_ENTRIES);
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
        const raw = phoenix.storage.get<PersistedTranslationCacheEntry[]>(CACHE_STORAGE_KEY);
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

function getTranslationCacheRecord(key: string) {
    const record = translationCache.get(key);
    if (!record) return undefined;
    if (isExpired(record.timestamp, Date.now(), CACHE_TTL_MS)) {
        translationCache.delete(key);
        schedulePersistentCacheSave();
        return undefined;
    }
    return record;
}

function setTranslationCacheRecord(key: string, value: TranslationValue) {
    translationCache.set(key, { value, timestamp: Date.now() });
    trimTranslationCache();
    schedulePersistentCacheSave();
}

export function clearAllTranslationCaches() {
    cacheEpoch++;
    translationCache = new Map();
    inflightTranslations = new Map();
    languageDecisionCache = new Map();
    inflightLanguageDetections = new Map();
    modelListRecords = new Map();
    inflightModelLists = new Map();
    lastModelError = null;
    cacheSaveToken++;
    try {
        phoenix.storage.delete(CACHE_STORAGE_KEY);
        phoenix.storage.delete(MODELS_STORAGE_KEY);
    } catch {}
}

export function clearModelListCache() {
    modelListRecords = new Map();
    inflightModelLists = new Map();
    try {
        phoenix.storage.delete(MODELS_STORAGE_KEY);
    } catch {}
}

export function getCacheSize() {
    return translationCache.size;
}

export function rememberMessage(message: MessageLike) {
    const channelId = message?.channel_id;
    if (!channelId || !message?.id) return;
    const list = recentMessages.get(channelId) ?? [];
    const index = list.findIndex(item => item.id === message.id);
    if (index >= 0) list[index] = message;
    else list.push(message);
    while (list.length > MAX_RECENT_PER_CHANNEL) list.shift();
    recentMessages.set(channelId, list);
}

export function forgetMessage(messageId: string, channelId?: string) {
    if (!channelId) return;
    const list = recentMessages.get(channelId);
    if (!list) return;
    const next = list.filter(message => message.id !== messageId);
    if (next.length) recentMessages.set(channelId, next);
    else recentMessages.delete(channelId);
}

export function forgetChannel(channelId: string) {
    recentMessages.delete(channelId);
}

function sanitizeContextLine(text: string) {
    return stripNoise(text).replace(/\s+/g, " ").slice(0, 120).trim();
}

async function getRecentConversationContext(channelId?: string, currentMessageId?: string, currentUserId?: string | null): Promise<string> {
    if (!channelId) return "";

    const choosePreceding = (messages: MessageLike[]): string => {
        for (let i = messages.length - 1; i >= 0; i--) {
            const message = messages[i];
            if (!message || (currentMessageId && message.id === currentMessageId)) continue;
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
        const discord = (phoenix as unknown as { discord?: { get?: (path: string) => Promise<{ json<T>(): T; }>; }; }).discord;
        if (!discord?.get) return "";
        const response = await discord.get(`/channels/${channelId}/messages?limit=5`);
        const data = response.json<MessageLike[]>();
        if (Array.isArray(data)) {
            // Discord returns newest first; reverse so choosePreceding picks the closest.
            line = choosePreceding(data.slice().reverse());
        }
    } catch {}
    return line;
}

async function classifyLanguageRemotely(text: string): Promise<LanguageDecision> {
    let lastError: Error | undefined;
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
            lastError = error instanceof Error ? error : new Error("Language detection failed");
        }
    }
    throw lastError ?? new Error("Language detection failed");
}

export async function detectLanguageSmart(text: string, kind: "incoming" | "outgoing"): Promise<LanguageDecision> {
    const settings = current();
    const normalized = stripNoise(text).toLowerCase();
    if (!normalized) return "ambiguous";

    const behavior = kind === "incoming" ? settings.ambiguousIncomingBehavior : settings.ambiguousOutgoingBehavior;
    const cacheKey = `${kind}:${behavior}:${normalized}`;
    const cached = languageDecisionCache.get(cacheKey);
    if (cached) return cached;

    const local = detectLanguage(normalized);
    if (local.decision !== "ambiguous") return rememberLanguageDecision(cacheKey, local.decision);
    if (behavior === "translate") return rememberLanguageDecision(cacheKey, "non-english");
    if (behavior === "skip") return rememberLanguageDecision(cacheKey, kind === "incoming" ? "english" : "ambiguous");

    const inflight = inflightLanguageDetections.get(cacheKey);
    if (inflight) return inflight;

    const promise = classifyLanguageRemotely(normalized)
        .catch(() => "ambiguous" as const)
        .finally(() => inflightLanguageDetections.delete(cacheKey));
    inflightLanguageDetections.set(cacheKey, promise);
    return rememberLanguageDecision(cacheKey, await promise);
}

function rememberLanguageDecision(key: string, decision: LanguageDecision) {
    if (languageDecisionCache.size >= LANGUAGE_CACHE_MAX) {
        const oldest = languageDecisionCache.keys().next().value;
        if (oldest !== undefined) languageDecisionCache.delete(oldest);
    }
    languageDecisionCache.set(key, decision);
    return decision;
}

async function requestTranslation(
    kind: "received" | "sent",
    text: string,
    context: RequestContext,
    mode: RequestMode
): Promise<TranslationValue> {
    const settings = current();
    const sourceHint = getSourceLanguage(kind);
    const targetLanguage = getTargetLanguage(kind);
    const baseSystemPrompt = (kind === "sent" ? settings.sentSystemPrompt : settings.systemPrompt).trim();

    const { masked, tokens } = maskEntities(text);
    if (!hasTranslatableText(masked)) {
        return { sourceLanguage: targetLanguage, text };
    }

    const detectedSource = sourceHint && sourceHint !== "auto" ? sourceHint : guessLanguageName(text);
    const displaySource = detectedSource ?? "another language";

    // TinyTranslate supports all 82 bundled-in-manifest languages once their
    // source/target packs are installed. The local path is only taken when
    // both language codes can be resolved (explicit settings, or the small
    // local auto-detect for Indonesian/English/major languages).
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

    const systemPrompt = tokens.length ? `${baseSystemPrompt}\n${PLACEHOLDER_NOTE}` : baseSystemPrompt;
    const userContent = buildUserContent({
        kind,
        target: targetLanguage,
        source: detectedSource ?? "auto",
        style: kind === "sent" ? settings.sentStyle : undefined,
        referencedText: context.referencedText,
        recentConversation: context.recentConversation,
        message: masked
    });

    const isBackground = kind !== "sent";
    const budget = Math.max(0, settings.rateLimitRetryBudgetSeconds || 0);
    const deadline = isBackground ? Date.now() + budget * 1000 : 0;
    let lastError: Error | undefined;

    for (;;) {
        let sawRateLimit = false;
        let soonestOpen = Infinity;

        for (const { config, model } of getProviderAttempts("translation", mode)) {
            const openAt = cooldownGate.openAt(gateKey(config));
            if (openAt > Date.now()) {
                sawRateLimit = true;
                soonestOpen = Math.min(soonestOpen, openAt);
                if (!lastError) lastError = new RateLimitError(`Rate limited by ${config.provider}`);
                continue;
            }

            try {
                const translated = await executeProviderRequest(
                    config, "translation", model, systemPrompt, userContent, settings.temperature, kind === "sent"
                );
                return {
                    sourceLanguage: displaySource,
                    text: restoreEntities(sanitizeTranslationOutput(translated), tokens)
                };
            } catch (error) {
                lastError = error instanceof Error ? error : new Error("Translation failed");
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

    throw lastError ?? new Error("No provider configured. Add an API key in the plugin settings.");
}

export interface TranslateMessageOptions {
    mode?: RequestMode;
    channelId?: string;
    currentUserId?: string | null;
}

async function translateCached(
    kind: "received" | "sent",
    text: string,
    keyInfo: { id?: string | null; editedTimestamp?: string | number | null; },
    context: RequestContext,
    mode: RequestMode
): Promise<TranslationValue> {
    const epoch = cacheEpoch;
    const target = getTargetLanguage(kind);
    const style = kind === "sent" ? current().sentStyle : undefined;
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

    const promise = requestTranslation(kind, text, context, mode)
        .catch(error => { throw error; })
        .finally(() => {
            if (inflightTranslations.get(key) === promise) inflightTranslations.delete(key);
        });
    inflightTranslations.set(key, promise);
    const result = await promise;
    if (epoch === cacheEpoch) setTranslationCacheRecord(key, result);
    return result;
}

export async function translateMessage(
    message: MessageLike,
    options: TranslateMessageOptions = {}
): Promise<TranslationValue> {
    const content = getMessageContent(message);
    if (!content) throw new Error("Nothing to translate");
    const settings = current();
    const mode: RequestMode = options.mode ?? "auto";
    const channelId = options.channelId ?? message.channel_id;
    const currentUserId = options.currentUserId ?? phoenix.here?.()?.userId ?? null;

    let recentConversation: string | undefined;
    if (settings.sendConversationContext) {
        const stripped = stripNoise(content);
        const isVeryShort = tokenizeWords(stripped).length <= 2 || stripped.length < 12;
        if (!isVeryShort) recentConversation = await getRecentConversationContext(channelId, message.id, currentUserId);
    }

    const edited = (message.edited_timestamp ?? message.editedTimestamp ?? null) as string | number | null;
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

export async function translateOutgoingText(text: string): Promise<TranslationValue> {
    const content = text.trim();
    if (!content) throw new Error("Nothing to translate");
    return translateCached("sent", content, { id: "text" }, {}, "auto");
}

async function fetchAvailableModels(
    provider: ConcreteProvider,
    endpointSetting: string,
    apiKey: string,
    forceRefresh: boolean
): Promise<ModelListRecord[]> {
    const key = `${provider}:${endpointSetting}:${apiKey ? apiKey.slice(-8) : "-"}`;
    const cached = modelListRecords.get(key);
    if (!forceRefresh && cached && Date.now() - cached.fetchedAt < MODEL_LIST_CACHE_TTL_MS) return cached.models;

    const inflight = inflightModelLists.get(key);
    if (inflight) return inflight;

    const promise = (async () => {
        const base = provider === "gemini"
            ? `${getModelsEndpoint(provider, endpointSetting)}?key=${encodeURIComponent(apiKey)}`
            : getModelsEndpoint(provider, endpointSetting);
        const result = await rawFetch(base, {
            method: "GET",
            headers: buildProviderHeaders(provider, apiKey)
        }, MODEL_LIST_TIMEOUT_MS);
        if (result.status < 200 || result.status >= 300) {
            throw new Error(`Model list request failed: HTTP ${result.status}`);
        }
        const models = parseModelsResponse(provider, result.data).map(model => ({ label: model.label, value: model.value }));
        if (!models.length) throw new Error("The provider returned no models");
        modelListRecords.set(key, { models, fetchedAt: Date.now() });
        persistModelList(provider, endpointSetting, apiKey, models);
        return models;
    })().catch(error => {
        if (cached) return cached.models;
        throw error;
    }).finally(() => inflightModelLists.delete(key));

    inflightModelLists.set(key, promise);
    return promise;
}

function persistModelList(provider: ConcreteProvider, endpointSetting: string, apiKey: string, models: ModelListRecord[]) {
    try {
        const record: PersistedModelList = {
            provider,
            endpoint: endpointSetting,
            keyTail: apiKey ? apiKey.slice(-8) : "",
            fetchedAt: Date.now(),
            models
        };
        phoenix.storage.set(MODELS_STORAGE_KEY, record);
    } catch {}
}

function loadPersistentModelList() {
    try {
        const stored = phoenix.storage.get<PersistedModelList>(MODELS_STORAGE_KEY);
        if (!stored || !Array.isArray(stored.models) || Date.now() - stored.fetchedAt >= MODEL_LIST_CACHE_TTL_MS) return;
        const settings = current();
        const primary = resolveProviderConfig("primary");
        if (!primary) return;
        const key = `${primary.provider}:${primary.endpointSetting}:${primary.apiKey ? primary.apiKey.slice(-8) : "-"}`;
        modelListRecords.set(key, { models: stored.models, fetchedAt: stored.fetchedAt });
        void settings;
    } catch {}
}

export async function refreshModelSuggestions(forceRefresh = true): Promise<ModelListRecord[]> {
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

export function getStoredModelSuggestions(): ModelListRecord[] {
    const config = resolveProviderConfig("primary");
    if (!config) return [];
    const key = `${config.provider}:${config.endpointSetting}:${config.apiKey ? config.apiKey.slice(-8) : "-"}`;
    return modelListRecords.get(key)?.models ?? [];
}

export function getLastModelError() {
    return lastModelError;
}

export async function runConnectionTest(): Promise<{ ok: boolean; message: string; }> {
    const config = resolveProviderConfig("primary");
    if (!config) return { ok: false, message: "No primary provider configured. Add an API key first." };

    try {
        const text = await executeProviderRequest(
            config, "translation", config.model,
            "You are a connection test. Reply with the single word: OK", "ping", 0
        );
        return { ok: true, message: `Connected to ${config.provider} using ${config.model}. Reply: ${text.slice(0, 40)}` };
    } catch (error) {
        const message = error instanceof Error ? error.message : "Connection failed";
        return { ok: false, message: redactSecret(message, config.apiKey) };
    }
}

export interface EngineStatus {
    primary: ConcreteProvider | null;
    fallback: ConcreteProvider | null;
    primaryModel: string;
    fallbackModel: string;
    configured: boolean;
    cacheSize: number;
    lastRateLimitProvider: string | null;
    lastRateLimitAt: number | null;
    modelSuggestions: number;
    lastModelError: string | null;
    configError: string | null;
}

export function getEngineStatus(): EngineStatus {
    const primary = resolveProviderConfig("primary");
    const fallback = resolveProviderConfig("fallback");
    return {
        primary: primary?.provider ?? lastResolvedProvider,
        fallback: fallback?.provider ?? lastFallbackResolvedProvider,
        primaryModel: primary ? (current().model || primary.model) : "",
        fallbackModel: fallback ? (current().fallbackProviderModel || fallback.model) : "",
        configured: primary !== null || parseApiAccounts().some(account => resolveAccountConfig(account) !== null),
        cacheSize: translationCache.size,
        lastRateLimitProvider,
        lastRateLimitAt,
        modelSuggestions: getStoredModelSuggestions().length,
        lastModelError,
        configError
    };
}
