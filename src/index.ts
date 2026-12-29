/*
 * LLM Translate for Sunbird / Discord Phoenix.
 * Rewritten for Sunbird from the Vencord plugin by ishizora.
 * Copyright 2026 zora0x; original portions Copyright 2026 ishizora.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { isEffectivelySame } from "./core/detection";
import { shouldPreviewOutgoing } from "./core/gating";
import { isTranslationEnabled as isTranslationEnabledPure } from "./core/gating";
import { friendlyTranslationError } from "./core/providers";
import type { LanguageDecision, TranslationValue } from "./core/types";
import * as engine from "./engine";
import { ensureLocalEngine, localEngineError, localEngineStatus, resetLocalEngineRetry } from "./local-engine";
import { openLocalManager } from "./local-manager";
import { getMessageContent, type MessageLike } from "./message";
import { defineSettings, type SettingsChangeKind } from "./settings";
import { setCurrentSettings } from "./settings-store";

const SCOPES_STORAGE_KEY = "llmTranslate.scopes.v1";
const MAX_KNOWN_MESSAGES = 3000;
const PREPARED_DRAFT_TTL_MS = 10 * 60 * 1000;

interface ScopeState {
    guilds: Record<string, boolean>;
    channels: Record<string, boolean>;
}

type TranslationState =
    | { status: "loading"; }
    | { status: "done"; value: TranslationValue; }
    | { status: "error"; error: string; }
    | { status: "skipped"; }
    | { status: "dismissed"; };

interface JobToken {
    token: number;
    generation: number;
}

interface OutgoingResult {
    send?: string;
    cancel?: boolean;
}

const scopes = loadScopes();
const translationStates = new Map<string, TranslationState>();
const renderedMessages = new Map<string, Phoenix.MessageContext>();
const knownMessages = new Map<string, MessageLike>();
const channelToGuild = new Map<string, string>();
const jobTokens = new Map<string, number>();
const preparedDrafts = new Map<string, { text: string; expiresAt: number; }>();

let incomingGeneration = 0;
let jobSequence = 0;
let initialized = false;
let unloaded = false;
let accessory: Phoenix.Remover | undefined;
let quickPanel: Phoenix.FloatingPanelHandle | undefined;
let quickPage: Phoenix.PageHandle | undefined;

const settings = defineSettings({
    onChanged: handleSettingChanged,
    testConnection: () => {
        void testConnectionAndToast();
    },
    refreshModels: () => {
        void refreshModelsAndShow();
    },
    clearCache: () => clearCachesAndReset(),
    showStatus: () => showStatusPage(),
    manageLocal: () => { void openLocalManager(); }
});
setCurrentSettings(settings);
engine.initEngine();

function formatError(error: unknown): string {
    if (error instanceof Error) return error.message || "Translation failed";
    if (typeof error === "string" && error) return error;
    return "Translation failed";
}

function toast(message: string) {
    try {
        phoenix.ui.toast(message);
    } catch {}
}

function logWarning(message: string) {
    try {
        phoenix.log.warn(message);
    } catch {}
}

function safely<T>(label: string, register: () => T): T | undefined {
    try {
        return register();
    } catch (error) {
        logWarning(`${label}: ${formatError(error)}`);
        return undefined;
    }
}

function validToggleMap(value: unknown): Record<string, boolean> {
    const out: Record<string, boolean> = {};
    if (!value || typeof value !== "object" || Array.isArray(value)) return out;
    for (const [key, flag] of Object.entries(value as Record<string, unknown>)) {
        if (typeof flag === "boolean" && /^\d+$/.test(key)) out[key] = flag;
    }
    return out;
}

function loadScopes(): ScopeState {
    try {
        const stored = phoenix.storage.get<Partial<ScopeState>>(SCOPES_STORAGE_KEY);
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

function isEnabled(guildId?: string | null, channelId?: string | null) {
    return isTranslationEnabledPure(scopes.guilds, scopes.channels, guildId, channelId);
}

function contextGuildId(channelId?: string | null): string | undefined {
    if (!channelId) return undefined;
    const mapped = channelToGuild.get(channelId);
    if (mapped) return mapped;
    const here = phoenix.here?.();
    if (here?.channelId === channelId && here.guildId) {
        channelToGuild.set(channelId, here.guildId);
        return here.guildId;
    }
    return undefined;
}

async function resolveGuildIdWithApi(channelId: string): Promise<string | undefined> {
    const mapped = contextGuildId(channelId);
    if (mapped) return mapped;
    try {
        const discord = (phoenix as unknown as {
            discord?: { get?: (path: string) => Promise<{ json<T>(): T; }>; };
        }).discord;
        if (!discord?.get) return undefined;
        const response = await Promise.race([
            discord.get(`/channels/${channelId}`),
            phoenix.sleep(3000).then(() => null)
        ]);
        if (!response) return undefined;
        const channel = response.json<{ guild_id?: string; }>();
        if (channel && typeof channel.guild_id === "string") {
            channelToGuild.set(channelId, channel.guild_id);
            return channel.guild_id;
        }
    } catch {}
    return undefined;
}

function rememberKnownMessage(message: MessageLike | null | undefined) {
    if (!message?.id) return;
    if (knownMessages.has(message.id)) knownMessages.delete(message.id);
    knownMessages.set(message.id, message);
    while (knownMessages.size > MAX_KNOWN_MESSAGES) {
        const oldest = knownMessages.keys().next().value;
        if (oldest === undefined) break;
        knownMessages.delete(oldest);
    }
    if (message.channel_id && message.guild_id) {
        channelToGuild.set(message.channel_id, message.guild_id);
    }
    engine.rememberMessage(message);
}

function resolveMessage(ctx: Phoenix.MessageContext): MessageLike | undefined {
    if (ctx.message) {
        const message = ctx.message as unknown as MessageLike;
        rememberKnownMessage(message);
        return message;
    }
    return knownMessages.get(ctx.messageId);
}

function refreshMessage(messageId: string) {
    if (unloaded) return;
    try {
        accessory?.update?.(messageId);
    } catch {}
}

function refreshVisible(predicate?: (message: MessageLike | undefined, ctx: Phoenix.MessageContext) => boolean) {
    if (unloaded) return;
    for (const [messageId, ctx] of renderedMessages) {
        const message = knownMessages.get(messageId) ?? (ctx.message as unknown as MessageLike | undefined);
        if (predicate && !predicate(message, ctx)) continue;
        refreshMessage(messageId);
    }
}

function newJob(messageId: string): JobToken {
    const token = ++jobSequence;
    jobTokens.set(messageId, token);
    return { token, generation: incomingGeneration };
}

function isCurrentJob(messageId: string, job: JobToken) {
    return !unloaded && job.generation === incomingGeneration && jobTokens.get(messageId) === job.token;
}

function finishJob(messageId: string, state: TranslationState) {
    translationStates.set(messageId, state);
}

function clearSkippedFor(predicate: (message: MessageLike) => boolean) {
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

function handleSettingChanged(kind: SettingsChangeKind) {
    if (kind === "local") {
        engine.clearAllTranslationCaches();
        resetIncomingViews();
        resetLocalEngineRetry();
        if (settings.localTinyTranslate) startLocalEngine(true);
        refreshQuickPanel();
        return;
    }
    // Provider/model, language, style, and prompt changes can invalidate cached results.
    // Incoming/scope settings also reset what is currently shown in the accessory.
    engine.clearAllTranslationCaches();
    // Toggling or tuning outgoing translation should not immediately re-translate every
    // incoming message already on screen. Outgoing results are computed on demand.
    if (kind !== "outgoing") resetIncomingViews();
    refreshQuickPanel();
}

function startLocalEngine(announce: boolean) {
    if (unloaded || !settings.localTinyTranslate) return;
    void ensureLocalEngine().then(ready => {
        if (unloaded) return;
        if (ready) {
            resetIncomingViews();
            refreshQuickPanel();
            if (announce) toast("Local TinyTranslate runtime ready. Packs download on first use or via Manage local languages.");
        } else if (announce) {
            toast(`Local TinyTranslate unavailable: ${localEngineError() ?? "load failed"}`);
            refreshQuickPanel();
        }
    });
}

function clearCachesAndReset() {
    engine.clearAllTranslationCaches();
    resetIncomingViews();
    toast("LLM Translate cache cleared.");
    refreshQuickPanel();
}

async function testConnectionAndToast() {
    const result = await engine.runConnectionTest();
    toast(result.message);
}

function renderTranslationState(state: TranslationState): string | { text: string; markup: boolean; } | null {
    switch (state.status) {
        case "loading":
            return "Translating…";
        case "done": {
            const note = state.value.sourceLanguage ? `\n-# Translated from ${state.value.sourceLanguage}` : "";
            return { text: `${state.value.text}${note}`, markup: true };
        }
        case "error":
            return `${friendlyTranslationError(state.error)} Open the message menu to retry.`;
        default:
            return null;
    }
}

function startAutoTranslation(ctx: Phoenix.MessageContext, message: MessageLike, content: string) {
    const messageId = ctx.messageId;
    const job = newJob(messageId);
    translationStates.set(messageId, { status: "loading" });

    void (async () => {
        if (settings.skipLikelyEnglish && engine.isEnglishTarget("received")) {
            const decision = await engine.detectLanguageSmart(content, "incoming");
            if (!isCurrentJob(messageId, job)) return;
            if (decision !== "non-english") {
                finishJob(messageId, { status: "skipped" });
                return;
            }
        }

        const value = await engine.translateMessage(message, {
            mode: "auto",
            channelId: message.channel_id ?? ctx.channelId ?? undefined,
            currentUserId: ctx.currentUserId
        });
        if (!isCurrentJob(messageId, job)) return;
        if (isEffectivelySame(value.text, content)) finishJob(messageId, { status: "skipped" });
        else finishJob(messageId, { status: "done", value });
    })().catch(error => {
        if (!isCurrentJob(messageId, job)) return;
        const raw = formatError(error);
        finishJob(messageId, { status: "error", error: raw });
        logWarning(`incoming translation failed: ${friendlyTranslationError(raw)}`);
    }).finally(() => {
        if (isCurrentJob(messageId, job)) refreshMessage(messageId);
    });
}

function baseAutoEligible(message: MessageLike, ctx: Phoenix.MessageContext): boolean {
    if (!settings.autoTranslateReceived) return false;
    const content = getMessageContent(message);
    if (!content) return false;
    if (!engine.canTranslateContent("received", content)) return false;
    const channelId = message.channel_id ?? ctx.channelId ?? undefined;
    if (!channelId) return false;
    if (!isEnabled(contextGuildId(channelId), channelId)) return false;
    if (message.author?.bot && !settings.translateBots) return false;
    const here = phoenix.here?.();
    if (here?.channelId && here.channelId !== channelId) return false;
    return true;
}

function runManualTranslation(ctx: Phoenix.MessageContext) {
    const message = resolveMessage(ctx);
    if (!message) {
        toast("LLM Translate could not read that message yet. Open it and try again.");
        return;
    }
    const content = getMessageContent(message);
    if (!content) {
        toast("Nothing to translate in that message.");
        return;
    }

    const messageId = ctx.messageId;
    const job = newJob(messageId);
    translationStates.set(messageId, { status: "loading" });
    refreshMessage(messageId);

    void (async () => {
        const value = await engine.translateMessage(message, {
            mode: "manual",
            channelId: message.channel_id ?? ctx.channelId ?? undefined,
            currentUserId: ctx.currentUserId
        });
        if (!isCurrentJob(messageId, job)) return;
        finishJob(messageId, { status: "done", value });
    })().catch(error => {
        if (!isCurrentJob(messageId, job)) return;
        finishJob(messageId, { status: "error", error: formatError(error) });
    }).finally(() => {
        if (isCurrentJob(messageId, job)) refreshMessage(messageId);
    });
}

function toggleChannelScope(channelId: string, guildId?: string) {
    const next = !isEnabled(guildId ?? contextGuildId(channelId), channelId);
    scopes.channels[channelId] = next;
    saveScopes();
    toast(`LLM incoming auto-translate ${next ? "enabled" : "disabled"} for this channel.`);
    if (next) {
        clearSkippedFor(message => message.channel_id === channelId);
        refreshVisible((message, ctx) => message?.channel_id === channelId || (!message && ctx.channelId === channelId));
    }
    refreshQuickPanel();
}

function toggleGuildScope(guildId: string) {
    const next = !isEnabled(guildId, undefined);
    scopes.guilds[guildId] = next;
    saveScopes();
    toast(`LLM incoming auto-translate ${next ? "enabled" : "disabled"} for this server.`);
    if (next) {
        clearSkippedFor(message => {
            const channelId = message.channel_id;
            return !!channelId && contextGuildId(channelId) === guildId;
        });
        refreshVisible(message => {
            const channelId = message?.channel_id;
            return !!channelId && contextGuildId(channelId) === guildId;
        });
    }
    refreshQuickPanel();
}

function clearMessageTranslation(ctx: Phoenix.MessageContext) {
    jobTokens.delete(ctx.messageId);
    translationStates.set(ctx.messageId, { status: "dismissed" });
    refreshMessage(ctx.messageId);
}

function rememberRendered(ctx: Phoenix.MessageContext): MessageLike | undefined {
    renderedMessages.set(ctx.messageId, ctx);
    while (renderedMessages.size > MAX_KNOWN_MESSAGES) {
        const oldest = renderedMessages.keys().next().value;
        if (oldest === undefined) break;
        renderedMessages.delete(oldest);
    }
    const message = resolveMessage(ctx);
    if (!message) return undefined;
    return message;
}

function registerGatewayHooks() {
    const gateway = phoenix.gateway;
    if (!gateway) return;

    safely("messageCreate hook", () => phoenix.hook(gateway.messageCreate, {
        after(message) {
            rememberKnownMessage(message as unknown as MessageLike);
        }
    }));

    safely("messageUpdate hook", () => phoenix.hook(gateway.messageUpdate, {
        after(message) {
            const updated = message as unknown as MessageLike;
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
            engine.forgetMessage(payload.id, payload.channel_id);
        }
    }));

    safely("messageDeleteBulk hook", () => phoenix.hook(gateway.messageDeleteBulk, {
        after(payload) {
            engine.forgetChannel(payload.channel_id);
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
                const message = ctx.message ? (ctx.message as unknown as MessageLike) : knownMessages.get(ctx.messageId);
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

function formatRefreshAge(provider: string | null, configured: boolean): string {
    if (!configured) return "Not configured — add an API key in Settings → Sunbird → Plugins → LLM Translate.";
    return provider ? `Configured (${provider})` : "Configured";
}

function buildStatusText(): string {
    const st = engine.getEngineStatus();
    const here = phoenix.here?.();
    const lines = [
        `Incoming: ${engine.getSourceLanguage("received")} → ${engine.getTargetLanguage("received")} · auto ${settings.autoTranslateReceived ? "ON" : "OFF"}`,
        `Outgoing: ${engine.getSourceLanguage("sent")} → ${engine.getTargetLanguage("sent")} · auto ${settings.autoTranslateSent ? "ON" : "OFF"}`,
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
    toast(`LLM outgoing auto-translate ${settings.autoTranslateSent ? "enabled" : "disabled"}.`);
    refreshQuickPanel();
}

function toggleCurrentChannelFromPanel() {
    const here = phoenix.here?.();
    if (!here?.channelId) {
        toast("Open a channel first.");
        return;
    }
    toggleChannelScope(here.channelId, here.guildId ?? undefined);
}

function toggleCurrentGuildFromPanel() {
    const here = phoenix.here?.();
    if (!here?.guildId) {
        toast("Open a server channel first.");
        return;
    }
    toggleGuildScope(here.guildId);
}

function buildQuickSections(): Phoenix.PageSection[] {
    const here = phoenix.here?.();
    const sections: Phoenix.PageSection[] = [];
    sections.push({ type: "text", title: "LLM Translate", text: buildStatusText() });
    const buttons: Phoenix.PageButton[] = [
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
            label: `This server: ${isEnabled(here.guildId, undefined) ? "ON" : "OFF"}`,
            onPress: () => {
                toggleCurrentGuildFromPanel();
                refreshQuickPanel();
            }
        });
    }
    buttons.push(
        { label: "Local languages", onPress: () => { void openLocalManager(); } },
        { label: "Test connection", onPress: () => { void testConnectionAndToast(); } },
        {
            label: "Fetch models",
            onPress: () => {
                void refreshModelsAndShow();
            }
        },
        {
            label: "Clear cache",
            onPress: () => {
                engine.clearAllTranslationCaches();
                resetIncomingViews();
                toast("LLM Translate cache cleared.");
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
        try { quickPanel.close(); } catch {}
        quickPanel = undefined;
    }
    if (quickPage) {
        try { quickPage.close(); } catch {}
        quickPage = undefined;
    }
}

function refreshQuickPanel() {
    if (unloaded) return;
    if (quickPanel) {
        try {
            const alive = quickPanel.update({ sections: buildQuickSections() });
            if (!alive) quickPanel = undefined;
        } catch {
            quickPanel = undefined;
        }
        return;
    }
    if (quickPage) {
        try { quickPage.close(); } catch {}
        quickPage = undefined;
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
        let panel: Phoenix.FloatingPanelHandle | undefined;
        panel = safely("quick panel", () => phoenix.ui.showFloatingPanel({
            title: "LLM Translate",
            width: 380,
            maxHeight: "fit",
            sections,
            onClose() {
                if (quickPanel === panel) quickPanel = undefined;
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
                    { label: "Refresh models", onPress: () => { void refreshModelsAndShow(); } },
                    { label: "Clear cache", onPress: () => clearCachesAndReset() }
                ]
            }
        ]
    }));
}

function showModelsPage() {
    const models = engine.getStoredModelSuggestions();
    const text = models.length
        ? models.map(model => model.value).join("\n")
        : (engine.getLastModelError() ?? "No model list loaded yet. Press Fetch models or use /llmtranslate models.");
    safely("models page", () => phoenix.ui.openPage({
        title: "LLM Translate Models",
        sections: [{ type: "code", title: "Provider models", text, monospace: true }]
    }));
}

async function refreshModelsAndShow() {
    try {
        const models = await engine.refreshModelSuggestions(true);
        toast(`Fetched ${models.length} models.`);
        showModelsPage();
    } catch (error) {
        const message = formatError(error);
        toast(message.length > 180 ? `${message.slice(0, 177)}...` : message);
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
                    const result = await engine.runConnectionTest();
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
                    engine.clearAllTranslationCaches();
                    resetIncomingViews();
                    ctx.reply("LLM Translate cache cleared.");
                    return;
                default:
                    ctx.reply("Use /llmtranslate panel, status, test, models, languages, or cache.");
            }
        }
    }));
}

function consumePreparedDraft(channelId: string, original: string): boolean {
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

async function previewOutgoingTranslation(original: string, translated: string): Promise<"send" | "edit" | "cancel"> {
    const choice = await phoenix.ui.choose({
        title: "Review translation",
        message: `Original:\n${original}\n\nTranslated:\n${translated}`,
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

function outgoingPreviewAllowed(translated: string, decision: LanguageDecision): boolean {
    return shouldPreviewOutgoing({
        translatedLength: translated.length,
        threshold: settings.previewLengthThreshold,
        detectionDecision: decision,
        previewAmbiguous: settings.previewAmbiguousOutgoing,
        previewLong: settings.previewLongOutgoing
    });
}

async function processOutgoingRequest(channelId: string, body: Record<string, unknown>, original: string): Promise<OutgoingResult | undefined> {
    if (!settings.autoTranslateSent) return;
    if (!original.trim()) return;
    if (settings.outgoingScope === "enabled") {
        const guildId = await resolveGuildIdWithApi(channelId);
        if (!isEnabled(guildId, channelId)) return;
    }
    if (consumePreparedDraft(channelId, original)) return;

    let detectionDecision: LanguageDecision = "non-english";
    if (settings.skipLikelyEnglish) {
        detectionDecision = await engine.detectLanguageSmart(original, "outgoing");
        if (detectionDecision === "ambiguous" && settings.ambiguousOutgoingBehavior === "skip") return;
    }

    const maxWaitMs = Math.max(1, settings.outgoingMaxWaitSeconds ?? 8) * 1000;
    const translated = await Promise.race([
        engine.translateOutgoingText(original).catch(() => null),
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
        toast("Translation copied and send cancelled. Paste it into the composer to edit.");
        return { cancel: true };
    }
    return { cancel: true };
}

function registerOutgoingInterceptor() {
    const discord = (phoenix as unknown as {
        discord?: {
            onRequest?: (
                filter: Phoenix.RequestFilter,
                handler: (req: Phoenix.InterceptedRequest) => Phoenix.RequestHookResult | Promise<Phoenix.RequestHookResult>,
                options?: Phoenix.FailureOptions
            ) => Phoenix.Remover;
        };
    }).discord;
    if (!discord?.onRequest) return;

    safely("outgoing interceptor", () => discord.onRequest!(
        { method: "POST", pathPrefix: "/channels/", pathSuffix: "/messages" },
        async (req) => {
            try {
                const match = /^\/channels\/(\d+)\/messages(?:\?.*)?$/.exec(req.path);
                if (!match) return;
                const channelId = match[1];
                let body: Record<string, unknown> | null;
                try {
                    body = req.json<Record<string, unknown>>();
                } catch {
                    return;
                }
                if (!body || Array.isArray(body) || typeof body.content !== "string") return;
                const original = body.content;
                const outcome = await processOutgoingRequest(channelId, body, original);
                if (!outcome) return;
                if (outcome.cancel) return false;
                if (outcome.send !== undefined) return { body: { ...body, content: outcome.send } };
                return;
            } catch (error) {
                // Fail open: never block a message send because translation or its UI failed.
                logWarning(`outgoing translation skipped: ${formatError(error)}`);
                return;
            }
        }
    ));
}

function initialize() {
    if (initialized) return;
    initialized = true;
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
        engine.stopEngine();
        translationStates.clear();
        renderedMessages.clear();
        knownMessages.clear();
        channelToGuild.clear();
        jobTokens.clear();
        preparedDrafts.clear();
        accessory = undefined;
    });
}

initialize();
