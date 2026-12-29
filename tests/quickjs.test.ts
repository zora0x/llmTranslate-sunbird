import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { before, test } from "node:test";
import { getQuickJS } from "quickjs-emscripten";
import { LOCAL_NATIVE_ARTIFACTS } from "../src/local-native-release";

let QuickJS: Awaited<ReturnType<typeof getQuickJS>>;
let pluginSource = "";
let mockSource = "";
const packageVersion = JSON.parse(readFileSync(resolve(process.cwd(), "package.json"), "utf8")).version as string;

before(async () => {
    QuickJS = await getQuickJS();
    pluginSource = readFileSync(resolve(process.cwd(), "dist/llmTranslate.js"), "utf8");
    mockSource = readFileSync(resolve(process.cwd(), "tests/mock-phoenix.js"), "utf8");
});

class Vm {
    private constructor(private runtime: any, private ctx: any) {}

    static async create(storage?: Record<string, unknown>, keepLocalSetting = false): Promise<Vm> {
        const runtime = QuickJS.newRuntime();
        const ctx = runtime.newContext();
        const vm = new Vm(runtime, ctx);
        vm.eval(mockSource);
        if (storage) vm.eval(`__mock.state.storage = ${JSON.stringify(storage)};`);
        vm.eval(pluginSource);
        // Existing tests exercise remote-provider paths. Keep the local helper off
        // unless a test explicitly enables it (or set localTinyTranslate true).
        if (!keepLocalSetting) vm.eval(`__mock.state.settingValues.localTinyTranslate = false`);
        vm.drain();
        return vm;
    }

    private unwrap(result: any): any {
        if (result.error) {
            const error = this.ctx.dump(result.error);
            result.error.dispose();
            throw new Error("QuickJS: " + JSON.stringify(error));
        }
        return result.value;
    }

    eval(code: string): any {
        const handle = this.unwrap(this.ctx.evalCode(code));
        try {
            return this.ctx.dump(handle);
        } finally {
            handle.dispose();
        }
    }

    drain(maxRounds = 500): number {
        let total = 0;
        for (let i = 0; i < maxRounds; i++) {
            const jobs = this.runtime.executePendingJobs();
            if (jobs.error) {
                const err = this.ctx.dump(jobs.error);
                jobs.error.dispose();
                throw new Error("QuickJS job error: " + JSON.stringify(err));
            }
            const count = Number(jobs.value);
            jobs.dispose?.();
            total += count;
            if (count === 0) return total;
        }
        throw new Error("QuickJS job drain exceeded limit");
    }

    async evalAsync(code: string): Promise<any> {
        const handle = this.unwrap(this.ctx.evalCode(code));
        try {
            for (let i = 0; i < 500; i++) {
                const state = this.ctx.getPromiseState(handle);
                if (state.type === "fulfilled") {
                    const value = this.ctx.dump(state.value);
                    state.value.dispose();
                    return value;
                }
                if (state.type === "rejected") {
                    const error = this.ctx.dump(state.error);
                    state.error.dispose();
                    throw new Error("QuickJS promise rejected: " + JSON.stringify(error));
                }
                const jobs = this.runtime.executePendingJobs();
                if (jobs.error) {
                    const err = this.ctx.dump(jobs.error);
                    jobs.error.dispose();
                    throw new Error("QuickJS job error: " + JSON.stringify(err));
                }
                const count = Number(jobs.value);
                jobs.dispose?.();
                if (count === 0) await new Promise(resolve => setImmediate(resolve));
            }
            throw new Error("QuickJS promise did not settle");
        } finally {
            handle.dispose();
        }
    }

    json<T = any>(code: string): T {
        const value = this.eval(`JSON.stringify(${code})`);
        if (value === undefined) return undefined as T;
        return JSON.parse(value) as T;
    }

    async jsonAsync<T = any>(code: string): Promise<T> {
        const value = await this.evalAsync(`JSON.stringify(await (${code}))`);
        return JSON.parse(value) as T;
    }

    snapshot(): any {
        return JSON.parse(this.eval("__mock.snapshot()"));
    }

    dispose() {
        this.ctx.dispose();
        this.runtime.dispose();
    }
}

const ID_EN_PACKS = [
    "core.ttpack.gz",
    "id.ttpack.gz", "id_in.ttpack.gz", "id_out.ttpack.gz",
    "en.ttpack.gz", "en_in.ttpack.gz", "en_out.ttpack.gz"
];

function preinstallIdEn(vm: Vm) {
    vm.eval(`__mock.state.nativePacks = ${JSON.stringify(ID_EN_PACKS)}`);
}

function managerButtonLabels(vm: Vm): string[] {
    return JSON.parse(vm.eval(`JSON.stringify(__mock.state.pages.at(-1).sections.filter(s => s.type === "buttons").flatMap(s => s.buttons.map(b => b.label)))`));
}

function message(id: string, content: string, extra: Record<string, unknown> = {}) {
    return {
        id,
        channel_id: "100",
        guild_id: "200",
        content,
        author: { id: "555", bot: false },
        timestamp: "2026-12-28T00:00:00.000Z",
        edited_timestamp: null,
        ...extra
    };
}

test("bundle has Sunbird manifest header and loads with the expected UI surface", async () => {
    const header = pluginSource.split("\n").slice(0, 8).join("\n");
    assert.match(header, /^\/\/ @description /);
    assert.match(header, new RegExp(`^// @version ${packageVersion.replace(/\./g, "\\.")}$`, "m"));
    assert.match(header, /^\/\/ @permissions gateway http discord native$/m);
    assert.ok(pluginSource.length < 500_000);

    const vm = await Vm.create();
    try {
        const snap = vm.snapshot();
        assert.deepEqual(snap.messageActions, ["Translate with LLM", "Clear LLM translation"]);
        assert.deepEqual(snap.composerButtons, ["LLM Translate"]);
        assert.equal(snap.menuActions.length, 2);
        assert.deepEqual(snap.commands, ["llmtranslate"]);
        assert.equal(snap.accessoryPresent, true);
        assert.equal(snap.unloads, 1);
        assert.equal(snap.settingValues.receivedOutput, "English");
        assert.equal(snap.settingValues.sentOutput, "Indonesian");
        assert.equal(snap.settingValues.autoTranslateReceived, true);
        assert.equal(snap.settingValues.autoTranslateSent, false);
        assert.deepEqual(snap.pages, []);
    } finally {
        vm.dispose();
    }
});

test("manual receipt translation uses LLM, protects entities, labels source and caches", async () => {
    const vm = await Vm.create();
    try {
        vm.json(`__mock.userSetSetting("apiKey", "sk-test-secret")`);
        vm.json(`__mock.userSetSetting("manualModel", "gpt-4.1-mini")`);
        vm.json(`__mock.queueFetch(200, {choices:[{message:{content:"Hello ⟦0⟧, how are you?"}}]})`);

        const msg = message("m1", "Halo <@123> apa kabar?");
        assert.equal(vm.json(`__mock.runMessageAction("Translate with LLM", ${JSON.stringify(msg)})`), true);
        vm.drain();
        const rendered = vm.json(`__mock.renderAccessory(${JSON.stringify(msg)})`);
        assert.equal(typeof rendered, "object");
        assert.match(rendered.text, /^Hello <@123>, how are you\?/);
        assert.match(rendered.text, /Translated from Indonesian/);
        assert.equal(rendered.markup, true);

        let snap = vm.snapshot();
        assert.equal(snap.fetchCalls.length, 1);
        assert.equal(snap.fetchCalls[0].authorization, true);
        const request = JSON.parse(snap.fetchCalls[0].body);
        assert.equal(request.model, "gpt-4.1-mini");
        const user = request.messages.find((part: any) => part.role === "user").content;
        assert.match(user, /Target language: English/);
        assert.match(user, /Source language: Indonesian/);
        assert.match(user, /\[MESSAGE TO TRANSLATE\]\nHalo ⟦0⟧ apa kabar\?\n\[END MESSAGE\]/);
        assert.match(request.messages[0].content, /Keep every such token exactly as-is/);

        assert.equal(vm.json(`__mock.runMessageAction("Translate with LLM", ${JSON.stringify(msg)})`), true);
        vm.drain();
        snap = vm.snapshot();
        assert.equal(snap.fetchCalls.length, 1, "same message and target should hit cache");
        assert.equal(vm.json(`__mock.renderAccessory(${JSON.stringify(msg)})`).text.includes("Hello <@123>"), true);
    } finally {
        vm.dispose();
    }
});

test("incoming auto-translate is opt-in, skips likely English locally, and translates Indonesian", async () => {
    const vm = await Vm.create();
    try {
        vm.json(`__mock.userSetSetting("apiKey", "sk-test")`);
        vm.json(`__mock.setAutoReply("I cannot open this, bro")`);
        const msg = message("m2", "gw gak bisa buka ini bg");

        assert.equal(vm.json(`__mock.renderAccessory(${JSON.stringify(msg)})`), null);
        assert.equal(vm.snapshot().fetchCalls.length, 0);

        vm.json(`__mock.runMenuAction("Auto-Translate This Channel (LLM)", {id:"100",target:"channel",channelId:"100",guildId:"200",currentUserId:"300"})`);
        vm.drain();
        assert.match(vm.snapshot().toasts.join("\n"), /enabled for this channel/);

        const first = vm.json(`__mock.renderAccessory(${JSON.stringify(msg)})`);
        assert.equal(typeof first, "string");
        assert.match(first, /Translating/);
        vm.drain();
        const second = vm.json(`__mock.renderAccessory(${JSON.stringify(msg)})`);
        assert.equal(second.text, "I cannot open this, bro\n-# Translated from Indonesian");
        assert.equal(vm.snapshot().fetchCalls.length, 1);

        const english = message("m3", "I cannot open this application at all");
        vm.json(`__mock.renderAccessory(${JSON.stringify(english)})`);
        vm.drain();
        assert.equal(vm.json(`__mock.renderAccessory(${JSON.stringify(english)})`), null);
        assert.equal(vm.snapshot().fetchCalls.length, 1, "English target skips English-looking incoming messages");
    } finally {
        vm.dispose();
    }
});

test("fallback provider runs after primary returns 429 and redacts the key", async () => {
    const vm = await Vm.create();
    try {
        vm.json(`__mock.userSetSetting("apiKey", "sk-main-secret")`);
        vm.json(`__mock.userSetSetting("provider", "openai")`);
        vm.json(`__mock.userSetSetting("fallbackProvider", "groq")`);
        vm.json(`__mock.userSetSetting("fallbackApiKey", "gsk-fallback-secret")`);
        vm.json(`__mock.userSetSetting("rateLimitRetryBudgetSeconds", 0)`);
        vm.json(`__mock.queueFetch(429, {error:{message:"rate limited for sk-main-secret"}})`);
        vm.json(`__mock.queueFetch(200, {choices:[{message:{content:"Hello world"}}]})`);
        vm.json(`__mock.setAutoReply("Hello world")`);
        const msg = message("m4", "halo dunia");
        vm.json(`__mock.runMessageAction("Translate with LLM", ${JSON.stringify(msg)})`);
        vm.drain();
        const rendered = vm.json(`__mock.renderAccessory(${JSON.stringify(msg)})`);
        assert.match(rendered.text, /Hello world/);
        const snap = vm.snapshot();
        assert.equal(snap.fetchCalls.length, 2);
        assert.match(snap.fetchCalls[0].url, /api\.openai\.com/);
        assert.match(snap.fetchCalls[1].url, /api\.groq\.com/);
        assert.ok(!snap.logs.join("\n").includes("sk-main-secret"));
    } finally {
        vm.dispose();
    }
});

test("universal target does not apply the English skip gate when targeting another language", async () => {
    const vm = await Vm.create();
    try {
        vm.json(`__mock.userSetSetting("apiKey", "sk-test")`);
        vm.json(`__mock.userSetSetting("receivedOutput", "Indonesian")`);
        vm.json(`__mock.setAutoReply("Halo semuanya, apa kabar hari ini?")`);
        vm.json(`__mock.runMenuAction("Auto-Translate This Channel (LLM)", {id:"100",target:"channel",channelId:"100",guildId:"200",currentUserId:"300"})`);
        const msg = message("m6", "hello everyone, how are you today?");
        vm.json(`__mock.renderAccessory(${JSON.stringify(msg)})`);
        vm.drain();
        const rendered = vm.json(`__mock.renderAccessory(${JSON.stringify(msg)})`);
        assert.equal(rendered.text, "Halo semuanya, apa kabar hari ini?\n-# Translated from another language");
        assert.equal(vm.snapshot().fetchCalls.length, 1);
    } finally {
        vm.dispose();
    }
});

test("local TinyTranslate loads through Sunbird native and translates Indonesian without a provider", async () => {
    const vm = await Vm.create();
    try {
        preinstallIdEn(vm);
        vm.json(`__mock.userSetSetting("localTinyTranslate", true)`);
        vm.drain();
        let snap = vm.snapshot();
        assert.equal(snap.nativeLoads.length, 1);
        assert.equal(snap.nativeLoads[0].url, LOCAL_NATIVE_ARTIFACTS.macos!.url);
        assert.equal(snap.nativeLoads[0].sha256, LOCAL_NATIVE_ARTIFACTS.macos!.sha256);
        assert.match(snap.toasts.join("\n"), /Local TinyTranslate runtime ready/);

        vm.json(`__mock.state.localReply = "I can't open this, ⟦0⟧."`);
        vm.json(`__mock.runMenuAction("Auto-Translate This Channel (LLM)", {id:"100",target:"channel",channelId:"100",guildId:"200",currentUserId:"300"})`);
        const msg = message("m-local", "gw gak bisa buka ini <@123>");
        vm.json(`__mock.renderAccessory(${JSON.stringify(msg)})`);
        vm.drain();
        const rendered = vm.json(`__mock.renderAccessory(${JSON.stringify(msg)})`);
        assert.equal(rendered.text, "I can't open this, <@123>.\n-# Translated from Indonesian");
        snap = vm.snapshot();
        assert.equal(snap.fetchCalls.length, 0, "local route must not call a remote provider");
        const translated = snap.nativeCalls.filter((call: any) => call.name === "tt_translate").at(-1);
        assert.ok(translated, "tt_translate must be called");
        assert.match(translated.text, /^gw gak bisa buka ini ⟦0⟧$/);
        assert.ok(snap.nativeCalls.some((call: any) => call.name === "tt_activate"));
    } finally {
        vm.dispose();
    }
});

test("local TinyTranslate stays lazy at startup and loads on first eligible message", async () => {
    const vm = await Vm.create(undefined, true);
    try {
        assert.equal(vm.snapshot().nativeLoads.length, 0, "startup must not download the helper");
        preinstallIdEn(vm);
        vm.json(`__mock.state.localReply = "Lazy local translation"`);
        vm.json(`__mock.runMenuAction("Auto-Translate This Channel (LLM)", {id:"100",target:"channel",channelId:"100",guildId:"200",currentUserId:"300"})`);
        const msg = message("m-lazy", "gw gak bisa buka ini bg");
        vm.json(`__mock.renderAccessory(${JSON.stringify(msg)})`);
        vm.drain();
        const rendered = vm.json(`__mock.renderAccessory(${JSON.stringify(msg)})`);
        assert.equal(rendered.text, "Lazy local translation\n-# Translated from Indonesian");
        const snap = vm.snapshot();
        assert.equal(snap.nativeLoads.length, 1);
        assert.equal(snap.fetchCalls.length, 0);
    } finally {
        vm.dispose();
    }
});

test("local language manager lists installed languages and can remove one", async () => {
    const vm = await Vm.create();
    try {
        preinstallIdEn(vm);
        vm.json(`__mock.pressSettingButton("localManagerButton")`);
        vm.drain();
        assert.equal(vm.snapshot().pages.at(-1).title, "Local TinyTranslate");
        let labels = managerButtonLabels(vm);
        assert.ok(labels.includes("Remove Bahasa Indonesia"), labels.join(" | "));
        assert.ok(labels.includes("Remove English"), labels.join(" | "));
        assert.ok(labels.some(label => label.startsWith("Add ")), "all other languages are addable");
        assert.ok(!labels.some(label => label.startsWith("Add Bahasa Indonesia")));

        // Click the Remove Bahasa Indonesia button, drain, and expect a refreshed manager.
        vm.json(`__mock.state.pages.at(-1).sections.filter(s => s.type === "buttons").flatMap(s => s.buttons).find(b => b.label === "Remove Bahasa Indonesia").onPress()`);
        vm.drain();
        labels = managerButtonLabels(vm);
        assert.ok(!labels.includes("Remove Bahasa Indonesia"), "removed language disappears from manager");
        assert.ok(labels.includes("Add Bahasa Indonesia (id)"), labels.join(" | "));
    } finally {
        vm.dispose();
    }
});

test("outgoing auto-translate supports preview send, edit/cancel, cancel, and prepared-draft reuse", async () => {
    const vm = await Vm.create();
    try {
        vm.json(`__mock.userSetSetting("apiKey", "sk-test")`);
        vm.json(`__mock.userSetSetting("autoTranslateSent", true)`);
        vm.json(`__mock.userSetSetting("sentOutput", "English")`);
        vm.json(`__mock.userSetSetting("previewLengthThreshold", 40)`);
        vm.json(`__mock.userSetSetting("previewLongOutgoing", false)`);

        vm.json(`__mock.setAutoReply("hello, how are you all doing?")`);
        let result = JSON.parse(await vm.evalAsync(`__mock.invokeOutgoingJSON("/channels/100/messages", {content:"halo apa kabar semua"})`));
        assert.equal(result.body.content, "hello, how are you all doing?");
        assert.equal(vm.snapshot().chooseCalls.length, 0);

        // Preview + cancel-send response returns false, so the request is dropped.
        vm.json(`__mock.userSetSetting("previewLongOutgoing", true)`);
        vm.json(`__mock.setAutoReply("hello everyone, how are you all doing today?")`);
        vm.json(`__mock.state.chooseQueue.push(2)`);
        result = JSON.parse(await vm.evalAsync(`__mock.invokeOutgoingJSON("/channels/100/messages", {content:"halo semua apa kabar"})`));
        assert.equal(result, false);
        assert.equal(vm.snapshot().chooseCalls.length, 1);

        // Preview + send response replaces content in the POST body.
        vm.json(`__mock.state.chooseQueue.push(0)`);
        vm.json(`__mock.setAutoReply("hello everyone, how are you all doing today?")`);
        result = JSON.parse(await vm.evalAsync(`__mock.invokeOutgoingJSON("/channels/100/messages", {content:"halo semua apa kabar ya"})`));
        assert.equal(result.body.content, "hello everyone, how are you all doing today?");
        assert.equal(vm.snapshot().chooseCalls.length, 2);

        // Preview + edit copies and cancels, and an immediate resend is not translated again.
        vm.json(`__mock.state.chooseQueue.push(1)`);
        vm.json(`__mock.setAutoReply("hello again everyone, I hope you are all doing well")`);
        result = JSON.parse(await vm.evalAsync(`__mock.invokeOutgoingJSON("/channels/100/messages", {content:"halo lagi semua"})`));
        assert.equal(result, false);
        let snap = vm.snapshot();
        assert.equal(snap.copy, "hello again everyone, I hope you are all doing well");
        assert.match(snap.toasts.join("\n"), /Translation copied and send cancelled/);
        const before = snap.fetchCalls.length;
        result = JSON.parse(await vm.evalAsync(`__mock.invokeOutgoingJSON("/channels/100/messages", {content:"hello again everyone, I hope you are all doing well"})`));
        assert.equal(result, null);
        assert.equal(vm.snapshot().fetchCalls.length, before);
    } finally {
        vm.dispose();
    }
});

test("cache persists through storage and is reused by a fresh plugin VM", async () => {
    const vm = await Vm.create();
    let storage: Record<string, unknown>;
    try {
        vm.json(`__mock.userSetSetting("apiKey", "sk-test")`);
        vm.json(`__mock.queueFetch(200, {choices:[{message:{content:"Good morning"}}]})`);
        const msg = message("m5", "selamat pagi");
        vm.json(`__mock.runMessageAction("Translate with LLM", ${JSON.stringify(msg)})`);
        vm.drain();
        const firstRender = vm.json(`__mock.renderAccessory(${JSON.stringify(msg)})`);
        assert.match(firstRender.text, /Good morning/);
        storage = JSON.parse(vm.eval(`JSON.stringify(__mock.state.storage)`));
        assert.ok(storage["llmTranslate.cache.v1"]);
    } finally {
        vm.dispose();
    }

    const second = await Vm.create(storage);
    try {
        second.json(`__mock.state.settingValues.apiKey = "sk-test"`);
        const msg = message("m5", "selamat pagi");
        second.json(`__mock.runMessageAction("Translate with LLM", ${JSON.stringify(msg)})`);
        second.drain();
        assert.match(second.json(`__mock.renderAccessory(${JSON.stringify(msg)})`).text, /Good morning/);
        assert.equal(second.snapshot().fetchCalls.length, 0, "fresh VM reused persisted translation");
    } finally {
        second.dispose();
    }
});

test("settings page buttons, quick panel, status and commands work", async () => {
    const vm = await Vm.create();
    try {
        vm.json(`__mock.userSetSetting("apiKey", "sk-test")`);
        vm.json(`__mock.queueFetch(200, {choices:[{message:{content:"OK"}}]})`);
        vm.json(`__mock.pressSettingButton("testConnectionButton")`);
        vm.drain();
        assert.match(vm.snapshot().toasts.join("\n"), /Connected to openai/);

        vm.json(`__mock.pressSettingButton("refreshModelsButton")`);
        vm.drain();
        let snap = vm.snapshot();
        assert.equal(snap.pages[0].title, "LLM Translate Models");
        assert.match(snap.toasts.join("\n"), /Fetched 2 models/);

        vm.json(`__mock.pressSettingButton("statusButton")`);
        snap = vm.snapshot();
        assert.equal(snap.pages[1].title, "LLM Translate Status");

        vm.json(`__mock.state.composerButtons[0].onPress({channelId:"100",currentUserId:"300",reply(){}})`);
        assert.equal(vm.snapshot().panels.length, 1);

        const result = JSON.parse(await vm.evalAsync(`__mock.runCommandJSON("llmtranslate","cache")`));
        assert.equal(result, null);
        assert.match(vm.snapshot().replies.join("\n"), /cache cleared/i);
        await vm.evalAsync(`__mock.runCommandJSON("llmtranslate","status")`);
        assert.equal(vm.snapshot().pages.at(-1).title, "LLM Translate Status");
    } finally {
        vm.dispose();
    }
});
