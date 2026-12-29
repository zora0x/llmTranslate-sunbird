/*
 * TinyTranslate runtime + on-demand language-pack manager.
 *
 * Sunbird's `phoenix.native` is only used to load the small signed/hashed
 * runtime. Packs are fetched by the plugin with `phoenix.fetch`, uploaded to
 * the runtime in base64 chunks, and cached by the runtime outside the plugin
 * storage. All native operations are serialized through one queue.
 */

import { LOCAL_NATIVE_ARTIFACTS } from "./local-native-release";
import {
    LOCAL_LANGUAGES,
    TT_PACK_BASE_URL,
    TT_PACK_SIZES,
    languageName,
    packNames
} from "./local-packs";

const BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const BASE64_CHUNK_BYTES = 256 * 1024;

export interface LocalStatus {
    cacheDir: string;
    core: boolean;
    packs: string[];
    languages: string[];
    active: { src: string; tgt: string; } | null;
}

let libraryId: number | null = null;
let loadPromise: Promise<boolean> | null = null;
let lastError: string | null = null;
let loadFailed = false;
let lastStatus: LocalStatus = { cacheDir: "", core: false, packs: [], languages: [], active: null };
let operationQueue: Promise<unknown> = Promise.resolve();

function errorText(error: unknown) {
    return error instanceof Error ? error.message : String(error);
}

function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = operationQueue.then(task, task);
    operationQueue = run.then(() => undefined, () => undefined);
    return run;
}

function normalizeStatus(raw: any): LocalStatus {
    return {
        cacheDir: typeof raw?.cache_dir === "string" ? raw.cache_dir : "",
        core: raw?.core === true,
        packs: Array.isArray(raw?.packs) ? raw.packs.filter((x: unknown) => typeof x === "string") : [],
        languages: Array.isArray(raw?.languages) ? raw.languages.filter((x: unknown) => typeof x === "string") : [],
        active: raw?.active && typeof raw.active.src === "string" && typeof raw.active.tgt === "string"
            ? { src: raw.active.src, tgt: raw.active.tgt }
            : null
    };
}

function callNative(name: string, arg = ""): string {
    if (libraryId === null) throw new Error("TinyTranslate runtime is not loaded");
    const value = phoenix.native?.call(libraryId, name, arg);
    if (value === undefined) throw new Error(`TinyTranslate ${name} returned no response`);
    return value;
}

function callNativeJson(name: string, arg = ""): any {
    const raw = callNative(name, arg);
    try {
        return JSON.parse(raw);
    } catch {
        throw new Error(`TinyTranslate ${name} returned invalid JSON`);
    }
}

function refreshStatusSync() {
    if (libraryId === null) return lastStatus;
    try {
        lastStatus = normalizeStatus(JSON.parse(callNative("tt_status")));
    } catch (error) {
        lastError = errorText(error);
    }
    return lastStatus;
}

export function getLocalStatus(): LocalStatus {
    if (libraryId !== null) refreshStatusSync();
    return {
        cacheDir: lastStatus.cacheDir,
        core: lastStatus.core,
        packs: lastStatus.packs.slice(),
        languages: lastStatus.languages.slice(),
        active: lastStatus.active ? { ...lastStatus.active } : null
    };
}

export function localEngineReady() {
    return libraryId !== null;
}

export function localEngineError() {
    return lastError;
}

export function localEngineStatus(): string {
    if (libraryId !== null) {
        const installed = lastStatus.languages.length;
        return installed ? `ready · ${installed} language${installed === 1 ? "" : "s"} installed` : "runtime ready · no language packs installed";
    }
    if (loadPromise) return "loading runtime…";
    if (phoenix.native == null) return "native permission not granted";
    if (loadFailed) return `unavailable: ${lastError ?? "load failed"}`;
    if (!LOCAL_NATIVE_ARTIFACTS[phoenix.platform]) return `no helper build for ${phoenix.platform}`;
    if (lastError) return `not ready: ${lastError}`;
    return "not started";
}

export function resetLocalEngineRetry() {
    if (libraryId === null) {
        loadFailed = false;
        lastError = null;
    }
}

/** Load the pack-manager runtime (small native library, no model data). */
export async function ensureLocalEngine(): Promise<boolean> {
    if (libraryId !== null) return true;
    if (loadPromise) return loadPromise;
    if (loadFailed) return false;

    const artifact = LOCAL_NATIVE_ARTIFACTS[phoenix.platform];
    if (!artifact) {
        lastError = `TinyTranslate has no helper artifact for ${phoenix.platform}`;
        return false;
    }
    if (!phoenix.native) {
        lastError = "Native permission is not granted. Accept Sunbird's native-code prompt or reload the plugin.";
        return false;
    }

    lastError = null;
    loadPromise = phoenix.native.load(artifact.url, artifact.sha256)
        .then(id => {
            libraryId = id;
            refreshStatusSync();
            return true;
        })
        .catch(error => {
            lastError = errorText(error);
            loadFailed = true;
            return false;
        })
        .finally(() => {
            loadPromise = null;
        });
    return loadPromise;
}

export function encodeBase64(data: Uint8Array): string {
    const parts: string[] = [];
    for (let start = 0; start < data.length; start += 3 * 8192) {
        const end = Math.min(start + 3 * 8192, data.length);
        let part = "";
        for (let i = start; i < end; i += 3) {
            const a = data[i];
            const hasB = i + 1 < end;
            const hasC = i + 2 < end;
            const b = hasB ? data[i + 1] : 0;
            const c = hasC ? data[i + 2] : 0;
            part += BASE64_ALPHABET[a >> 2]
                + BASE64_ALPHABET[((a & 3) << 4) | (b >> 4)]
                + (hasB ? BASE64_ALPHABET[((b & 15) << 2) | (c >> 6)] : "=")
                + (hasC ? BASE64_ALPHABET[c & 63] : "=");
        }
        parts.push(part);
    }
    return parts.join("");
}

async function uploadPack(filename: string, bytes: Uint8Array) {
    const begin = callNativeJson("tt_put_begin", filename);
    if (!begin?.ok) throw new Error(begin?.error ?? `could not start ${filename}`);
    try {
        for (let offset = 0; offset < bytes.length; offset += BASE64_CHUNK_BYTES) {
            const chunk = bytes.subarray(offset, Math.min(offset + BASE64_CHUNK_BYTES, bytes.length));
            const result = callNativeJson("tt_put_chunk", encodeBase64(chunk));
            if (!result?.ok) throw new Error(result?.error ?? `could not write ${filename}`);
        }
        const commit = callNativeJson("tt_put_commit");
        if (!commit?.ok) throw new Error(commit?.error ?? `could not commit ${filename}`);
        return commit;
    } catch (error) {
        try { callNativeJson("tt_put_abort"); } catch {}
        throw error;
    }
}

async function downloadPack(filename: string) {
    const response = await phoenix.fetch(TT_PACK_BASE_URL + filename);
    if (!response.ok) throw new Error(`Pack download failed (${response.status}): ${filename}`);
    const bytes = response.bytes();
    const expected = TT_PACK_SIZES[filename];
    if (expected !== undefined && bytes.length !== expected) {
        throw new Error(`Pack size mismatch for ${filename}: got ${bytes.length}, expected ${expected}`);
    }
    await uploadPack(filename, bytes);
    refreshStatusSync();
}

function isInstalled(code: string) {
    return lastStatus.languages.includes(code);
}

async function ensureCoreInternal() {
    refreshStatusSync();
    if (!lastStatus.core) {
        if (TT_PACK_SIZES["core.ttpack.gz"] === undefined) throw new Error("Core pack size is unknown");
        await downloadPack("core.ttpack.gz");
    }
}

async function installLanguageInternal(code: string) {
    if (!LOCAL_LANGUAGES.some(language => language.code === code)) throw new Error(`Unknown TinyTranslate language: ${code}`);
    if (!(await ensureLocalEngine())) throw new Error(lastError ?? "TinyTranslate runtime failed to load");
    refreshStatusSync();
    if (isInstalled(code)) return;
    await ensureCoreInternal();
    const names = packNames(code);
    for (const file of [names.shared, names.inbound, names.outbound]) {
        if (!lastStatus.packs.includes(file)) await downloadPack(file);
    }
    refreshStatusSync();
}

/** Add all three packs for a language (shared + source encoder + target decoder). */
export function installLocalLanguage(code: string): Promise<void> {
    return enqueue(async () => {
        try {
            await installLanguageInternal(code);
            lastError = null;
        } catch (error) {
            lastError = errorText(error);
            throw error;
        }
    });
}

/** Remove a language's packs; clears the active translator when it is in use. */
export function removeLocalLanguage(code: string): Promise<void> {
    return enqueue(async () => {
        if (!(await ensureLocalEngine())) throw new Error(lastError ?? "TinyTranslate runtime failed to load");
        try {
            const result = callNativeJson("tt_remove_language", code);
            if (result?.ok === false) throw new Error(result.error ?? "could not remove language");
            refreshStatusSync();
            lastError = null;
        } catch (error) {
            lastError = errorText(error);
            throw error;
        }
    });
}

async function ensurePairInternal(srcCode: string, tgtCode: string) {
    if (!(await ensureLocalEngine())) throw new Error(lastError ?? "TinyTranslate runtime failed to load");
    refreshStatusSync();
    await ensureCoreInternal();
    await installLanguageInternal(srcCode);
    await installLanguageInternal(tgtCode);
    if (lastStatus.active?.src === srcCode && lastStatus.active?.tgt === tgtCode) return;
    const result = callNativeJson("tt_activate", JSON.stringify({ src: srcCode, tgt: tgtCode }));
    if (!result?.ok) throw new Error(result?.error ?? `could not activate ${srcCode}->${tgtCode}`);
    refreshStatusSync();
}

/**
 * Translate locally. Missing language packs are downloaded on demand; any
 * failure returns undefined so the caller can fall back to the remote LLM.
 */
export function translateLocal(text: string, srcCode: string, tgtCode: string): Promise<string | undefined> {
    return enqueue(async () => {
        try {
            await ensurePairInternal(srcCode, tgtCode);
            const output = callNative("tt_translate", text);
            return output || undefined;
        } catch (error) {
            lastError = errorText(error);
            return undefined;
        }
    });
}

export function localLanguageSize(code: string) {
    const names = packNames(code);
    return [names.shared, names.inbound, names.outbound].reduce((sum, name) => sum + (TT_PACK_SIZES[name] ?? 0), 0);
}

export function corePackSize() {
    return TT_PACK_SIZES["core.ttpack.gz"] ?? 0;
}

export function availableLocalLanguages() {
    return LOCAL_LANGUAGES.map(language => ({
        code: language.code,
        label: languageName(language.code),
        bytes: localLanguageSize(language.code)
    }));
}

export function installedLocalLanguages() {
    return getLocalStatus().languages.map(code => ({
        code,
        label: languageName(code),
        bytes: localLanguageSize(code)
    }));
}
