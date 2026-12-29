/*
 * Loads the optional TinyTranslate helper through Sunbird's permissioned
 * native library API. The helper is downloaded and verified by Sunbird;
 * this module never fetches or executes anything on its own.
 */

import { LOCAL_NATIVE_SHA256, LOCAL_NATIVE_URL } from "./local-native-release";

let libraryId: number | null = null;
let loadPromise: Promise<boolean> | null = null;
let lastError: string | null = null;
let loadFailed = false;

function errorText(error: unknown) {
    return error instanceof Error ? error.message : String(error);
}

export function localEngineReady() {
    return libraryId !== null;
}

export function localEngineError() {
    return lastError;
}

export function resetLocalEngineRetry() {
    if (libraryId === null) {
        loadFailed = false;
        lastError = null;
    }
}

export function localEngineStatus(): string {
    if (libraryId !== null) return "ready";
    if (phoenix.platform !== "macos") return "unavailable on this platform (macOS Apple Silicon helper only)";
    if (!phoenix.native) return "native permission not granted";
    if (loadPromise) return "downloading helper…";
    if (lastError) return `unavailable: ${lastError}`;
    return "not started";
}

/**
 * Ask Sunbird to download, hash-check, load and initialise the macOS arm64
 * TinyTranslate helper. Safe to call repeatedly.
 */
export async function ensureLocalEngine(): Promise<boolean> {
    if (libraryId !== null) return true;
    if (phoenix.platform !== "macos") {
        lastError = "TinyTranslate helper currently supports macOS Apple Silicon only";
        return false;
    }
    if (!phoenix.native) {
        lastError = "Native permission is not granted. Accept Sunbird's native-code prompt or reload the plugin.";
        return false;
    }
    if (loadPromise) return loadPromise;
    if (loadFailed) return false;

    const native = phoenix.native;
    lastError = null;
    loadPromise = native.load(LOCAL_NATIVE_URL, LOCAL_NATIVE_SHA256)
        .then(id => {
            libraryId = id;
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

/** Translate Indonesian text to English with the loaded helper. */
export function translateLocalIdEn(text: string): string | undefined {
    if (libraryId === null) return undefined;
    try {
        const output = phoenix.native?.call(libraryId, "tt_translate_id_en", text);
        if (output === undefined) {
            lastError = "TinyTranslate returned no translation";
            return undefined;
        }
        return output;
    } catch (error) {
        lastError = errorText(error);
        return undefined;
    }
}
