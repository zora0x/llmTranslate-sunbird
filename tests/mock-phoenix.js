/* Test harness: a small in-memory Sunbird host for running the real QuickJS bundle. */
(() => {
    const state = {
        settingDefs: {},
        settingValues: {},
        storage: {},
        toasts: [],
        fetchQueue: [],
        fetchCalls: [],
        autoReply: "Halo dari mock",
        here: { channelId: "100", guildId: "200", userId: "300" },
        accessory: null,
        accessoryUpdates: [],
        messageActions: [],
        menuActions: [],
        composerButtons: [],
        commands: [],
        hooks: {},
        unloads: [],
        discordGetQueue: [],
        chooseQueue: [],
        chooseCalls: [],
        requestInterceptor: null,
        pages: [],
        panels: [],
        panelUpdates: [],
        logs: [],
        copied: null,
        replies: [],
        channelGuilds: { "100": "200", "101": "200", "102": null },
        accessoryRemoved: false,
        pageCloses: 0,
        nativeLoads: [],
        nativeCalls: [],
        nativeLoadFails: false,
        nativePacks: [],
        nativeActive: null,
        nativeWriting: null,
        localReply: "Mock local translation"
    };

    function clone(value) {
        if (value === undefined) return undefined;
        return JSON.parse(JSON.stringify(value));
    }

    function makeResponse(status, body) {
        const text = typeof body === "string" ? body : JSON.stringify(body);
        return {
            status,
            ok: status >= 200 && status < 300,
            text() { return text; },
            json() { return JSON.parse(text); },
            bytes() { return new Uint8Array(); }
        };
    }

    function queuedResponse(method) {
        const item = state.fetchQueue.shift();
        if (item) return item;
        if (method === "GET") return { status: 200, body: { data: [{ id: "mock-model" }, { id: "mock-model-mini" }] } };
        return { status: 200, body: { choices: [{ message: { content: state.autoReply } }] } };
    }

    const settingsApi = {};

    const phoenix = {
        platform: "macos",
        gateway: {
            messageCreate: "messageCreate",
            messageUpdate: "messageUpdate",
            messageDelete: "messageDelete",
            messageDeleteBulk: "messageDeleteBulk",
            guildCreate: "guildCreate"
        },
        settings: {
            define(schema) {
                state.settingDefs = schema;
                for (const [key, def] of Object.entries(schema)) {
                    if (def.type === "button" || def.type === "notice") continue;
                    let initial;
                    if (def.default !== undefined) initial = clone(def.default);
                    else if (def.type === "switch") initial = false;
                    else if (def.type === "number" || def.type === "slider") initial = 0;
                    else if (def.type === "multiselect") initial = [];
                    else initial = "";
                    state.settingValues[key] = initial;
                    Object.defineProperty(settingsApi, key, {
                        enumerable: true,
                        get() { return state.settingValues[key]; },
                        set(value) { state.settingValues[key] = clone(value); }
                    });
                }
                return settingsApi;
            },
            requestRestart() {},
            cancelRestart() {}
        },
        storage: {
            get(key) { return clone(state.storage[key]); },
            set(key, value) { state.storage[key] = clone(value); },
            delete(key) { delete state.storage[key]; },
            keys() { return Object.keys(state.storage); }
        },
        log: {
            debug(...args) { state.logs.push("debug " + args.join(" ")); },
            info(...args) { state.logs.push("info " + args.join(" ")); },
            warn(...args) { state.logs.push("warn " + args.join(" ")); },
            error(...args) { state.logs.push("error " + args.join(" ")); }
        },
        fetch(url, init) {
            const method = String(init && init.method || "GET").toUpperCase();
            state.fetchCalls.push({
                url,
                method,
                body: init && init.body != null ? String(init.body) : null,
                authorization: !!(init && init.headers && init.headers.Authorization)
            });
            const item = queuedResponse(method);
            return Promise.resolve(makeResponse(item.status, item.body));
        },
        sleep(ms) {
            // Long waits represent cancellation/timeout gates. Keep them pending so the
            // faster mocked operation wins the race; short cache debounces resolve normally.
            if (Number(ms) >= 1000) return new Promise(() => {});
            return Promise.resolve();
        },
        randomBytes(length) {
            const out = new Uint8Array(length);
            for (let i = 0; i < length; i++) out[i] = (i * 17 + 3) & 255;
            return out;
        },
        onUnload(callback) { state.unloads.push(callback); },
        hook(signal, hooks) {
            state.hooks[signal] = hooks;
            return function () {};
        },
        here() { return state.here; },
        commands: {
            register(options) {
                state.commands.push(options);
                return function () {};
            },
            list() { return state.commands.map(command => ({ name: command.name, description: command.description || "", plugin: "llmTranslate" })); }
        },
        native: {
            load(url, sha256) {
                state.nativeLoads.push({ url, sha256 });
                if (state.nativeLoadFails) return Promise.reject(new Error("native permission denied"));
                return Promise.resolve(1);
            },
            call(id, name, arg) {
                state.nativeCalls.push({ id, name, text: arg === undefined ? "" : String(arg) });
                const text = arg === undefined ? "" : String(arg);
                const js = (value) => JSON.stringify(value);
                const languages = () => {
                    const codes = new Set();
                    for (const name of state.nativePacks) {
                        const m = /^([a-z0-9-]+)(?:_in|_out)?\.ttpack\.gz$/.exec(name);
                        if (m) codes.add(m[1]);
                    }
                    return [...codes].filter(code =>
                        ["", "_in", "_out"].every(suffix => state.nativePacks.includes(code + suffix + ".ttpack.gz"))
                    ).sort();
                };
                const status = () => js({
                    cache_dir: "/mock/tt-cache",
                    core: state.nativePacks.includes("core.ttpack.gz"),
                    packs: state.nativePacks.slice().sort(),
                    languages: languages(),
                    active: state.nativeActive
                });
                switch (name) {
                    case "tt_status": return status();
                    case "tt_put_begin":
                        state.nativeWriting = { name: text, chunks: [] };
                        return js({ ok: true });
                    case "tt_put_chunk":
                        if (!state.nativeWriting) return js({ ok: false, error: "no writer" });
                        state.nativeWriting.chunks.push(text);
                        return js({ ok: true });
                    case "tt_put_commit": {
                        if (!state.nativeWriting) return js({ ok: false, error: "no writer" });
                        if (!state.nativePacks.includes(state.nativeWriting.name)) state.nativePacks.push(state.nativeWriting.name);
                        state.nativeWriting = null;
                        return js({ ok: true });
                    }
                    case "tt_put_abort":
                        state.nativeWriting = null;
                        return js({ ok: true });
                    case "tt_remove_language": {
                        const code = text;
                        state.nativePacks = state.nativePacks.filter(pack => !["", "_in", "_out"].some(suffix => pack === code + suffix + ".ttpack.gz"));
                        if (state.nativeActive && (state.nativeActive.src === code || state.nativeActive.tgt === code)) state.nativeActive = null;
                        return js({ ok: true });
                    }
                    case "tt_activate": {
                        const pair = JSON.parse(text);
                        const need = ["core.ttpack.gz", `${pair.src}.ttpack.gz`, `${pair.src}_in.ttpack.gz`, `${pair.tgt}.ttpack.gz`, `${pair.tgt}_out.ttpack.gz`];
                        if (!need.every(pack => state.nativePacks.includes(pack))) return js({ ok: false, error: "missing packs" });
                        state.nativeActive = { src: pair.src, tgt: pair.tgt };
                        return js({ ok: true, active: state.nativeActive });
                    }
                    case "tt_translate":
                        return state.nativeActive ? state.localReply : "";
                    default:
                        return undefined;
                }
            }
        },
        discord: {
            onRequest(filter, handler, options) {
                state.requestInterceptor = { filter, handler, options };
                return function () {};
            },
            get(path) {
                const next = state.discordGetQueue.shift();
                if (next !== undefined) {
                    if (next && next.__error) return Promise.reject(new Error(next.__error));
                    return Promise.resolve({
                        status: 200,
                        ok: true,
                        text() { return JSON.stringify(next); },
                        json() { return clone(next); }
                    });
                }
                const match = /^\/channels\/(\d+)$/.exec(path);
                if (match) {
                    return Promise.resolve({
                        status: 200,
                        ok: true,
                        text() { return JSON.stringify({ id: match[1], guild_id: state.channelGuilds[match[1]] || null }); },
                        json() { return { id: match[1], guild_id: state.channelGuilds[match[1]] || null }; }
                    });
                }
                return Promise.reject(new Error("No discord mock for " + path));
            }
        },
        ui: {
            addMessageAccessory(options) {
                state.accessory = options;
                const remover = function () { state.accessoryRemoved = true; state.accessory = null; };
                remover.update = function (id) { state.accessoryUpdates.push(id); };
                return remover;
            },
            addMessageAction(options) {
                state.messageActions.push(options);
                return function () {};
            },
            addMenuAction(options) {
                state.menuActions.push(options);
                return function () {};
            },
            addComposerButton(options) {
                state.composerButtons.push(options);
                return function () {};
            },
            openPage(options) {
                state.pages.push(options);
                let closed = false;
                return { close() { if (!closed) { closed = true; state.pageCloses++; } } };
            },
            showFloatingPanel(options) {
                state.panels.push(options);
                const panel = {
                    id: state.panels.length,
                    update(update) { state.panelUpdates.push(update); return true; },
                    setHeader() { return true; },
                    move() { return true; },
                    minimize() { return true; },
                    close() { return true; }
                };
                return panel;
            },
            choose(options) {
                state.chooseCalls.push(options);
                const next = state.chooseQueue.length ? state.chooseQueue.shift() : 0;
                return Promise.resolve(next);
            },
            copy(text) { state.copied = String(text); },
            toast(text) { state.toasts.push(String(text)); }
        }
    };
    globalThis.phoenix = phoenix;

    function normalized(value) {
        if (value === undefined) return null;
        try { return JSON.parse(JSON.stringify(value)); } catch { return String(value); }
    }

    const helpers = {
        state,
        normalize: normalized,
        setHere(channelId, guildId, userId) {
            state.here = { channelId, guildId, userId: userId || "300" };
        },
        userSetSetting(key, value) {
            const def = state.settingDefs[key];
            state.settingValues[key] = clone(value);
            if (def && typeof def.onChange === "function") def.onChange(clone(value));
            return state.settingValues[key];
        },
        pressSettingButton(key) {
            const def = state.settingDefs[key];
            if (!def || def.type !== "button") throw new Error("No button setting: " + key);
            return def.onPress();
        },
        queueFetch(status, body) {
            state.fetchQueue.push({ status, body });
        },
        setAutoReply(text) { state.autoReply = text; },
        renderAccessory(message, channelId, currentUserId) {
            if (!state.accessory) throw new Error("No accessory registered");
            const ctx = {
                messageId: message.id,
                channelId: channelId || message.channel_id || "100",
                currentUserId: currentUserId || "300",
                message
            };
            return normalized(state.accessory.render(ctx));
        },
        runMessageAction(label, message, channelId, currentUserId) {
            const action = state.messageActions.find(item => item.label === label);
            if (!action) throw new Error("No message action: " + label);
            const ctx = {
                messageId: message.id,
                channelId: channelId || message.channel_id || "100",
                currentUserId: currentUserId || "300",
                message
            };
            if (action.visible && !action.visible(ctx)) return false;
            action.onPress(ctx);
            return true;
        },
        runMenuAction(label, ctx) {
            const action = state.menuActions.find(item => item.label === label);
            if (!action) throw new Error("No menu action: " + label);
            action.onPress(ctx);
            return true;
        },
        triggerHook(signal, payload) {
            const hooks = state.hooks[signal];
            if (!hooks) throw new Error("No hook: " + signal);
            if (hooks.after) hooks.after(payload, true);
            if (hooks.before) return hooks.before(payload);
            return undefined;
        },
        async invokeOutgoingJSON(path, body) {
            if (!state.requestInterceptor) throw new Error("No request interceptor registered");
            const bodyText = JSON.stringify(body);
            const req = {
                method: "POST",
                path,
                body: bodyText,
                json() { return JSON.parse(bodyText); }
            };
            const result = await state.requestInterceptor.handler(req);
            return JSON.stringify(result === undefined ? null : result);
        },
        async runCommandJSON(name, subcommand, options) {
            const command = state.commands.find(item => item.name === name);
            if (!command) throw new Error("No command: " + name);
            const ctx = {
                subcommand: subcommand ? [subcommand] : [],
                options: options || {},
                channelId: state.here.channelId,
                currentUserId: state.here.userId,
                reply(text) { state.replies.push(String(text)); }
            };
            const result = await command.execute("", ctx);
            return JSON.stringify(result === undefined ? null : result);
        },
        snapshot() {
            return JSON.stringify({
                toasts: state.toasts,
                accessoryUpdates: state.accessoryUpdates,
                fetchCalls: state.fetchCalls,
                chooseCalls: state.chooseCalls,
                settingValues: state.settingValues,
                logs: state.logs,
                replies: state.replies,
                copy: state.copied,
                panels: state.panels.map(panel => ({ title: panel.title, sections: panel.sections.length })),
                pages: state.pages.map(page => ({ title: page.title, sections: page.sections.length })),
                messageActions: state.messageActions.map(item => item.label),
                menuActions: state.menuActions.map(item => item.label),
                composerButtons: state.composerButtons.map(item => item.label),
                commands: state.commands.map(item => item.name),
                unloads: state.unloads.length,
                accessoryPresent: !!state.accessory,
                accessoryUpdatesCount: state.accessoryUpdates.length,
                nativeLoads: state.nativeLoads,
                nativeCalls: state.nativeCalls
            });
        }
    };
    globalThis.__mock = helpers;
})();
