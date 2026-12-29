/*
 * Local TinyTranslate language manager.
 * Uses Sunbird page sections made only of text + buttons so the manager works
 * on desktop and on mobile (mobile pages support those two section kinds).
 */

import {
    availableLocalLanguages,
    corePackSize,
    ensureLocalEngine,
    getLocalStatus,
    installedLocalLanguages,
    installLocalLanguage,
    localEngineError,
    removeLocalLanguage,
    resetLocalEngineRetry
} from "./local-engine";

let managerPage: Phoenix.PageHandle | undefined;

function closeManagerPage() {
    try { managerPage?.close(); } catch {}
    managerPage = undefined;
}

function shortName(name: string) {
    return /\(([^)]+)\)/.exec(name)?.[1] ?? name;
}

function mib(bytes: number) {
    return `${(bytes / 1024 / 1024).toFixed(1)} MiB`;
}

function toast(text: string) {
    try { phoenix.ui.toast(text); } catch {}
}

function errorText(error: unknown) {
    return error instanceof Error ? error.message : String(error);
}

function openPage(sections: Phoenix.PageSection[]) {
    closeManagerPage();
    managerPage = phoenix.ui.openPage({
        title: "Local TinyTranslate",
        sections
    });
}

export async function openLocalManager() {
    resetLocalEngineRetry();
    const ready = await ensureLocalEngine();
    if (!ready) {
        openPage([
            {
                type: "text",
                title: "Local TinyTranslate is not ready",
                text: `The native runtime could not load: ${localEngineError() ?? "native permission was not granted"}.\n\nAccept Sunbird's native-code prompt or reload the plugin, then press Try again. Remote LLM translation is unaffected.`
            },
            {
                type: "buttons",
                buttons: [{ label: "Try again", onPress: () => { void openLocalManager(); } }]
            }
        ]);
        return;
    }

    const status = getLocalStatus();
    const installed = installedLocalLanguages();
    const installedCodes = new Set(installed.map(language => language.code));
    const available = availableLocalLanguages().filter(language => !installedCodes.has(language.code));
    const sections: Phoenix.PageSection[] = [
        {
            type: "text",
            title: "Local TinyTranslate",
            text: [
                `Runtime: ready`,
                `Core pack: ${status.core ? "installed" : "not installed"} (${mib(corePackSize())})`,
                `Active pair: ${status.active ? `${status.active.src} → ${status.active.tgt}` : "none"}`,
                `Installed languages: ${installed.length ? installed.map(language => shortName(language.label)).join(", ") : "none"}`,
                "",
                "Add a language once (~17 MiB average, all three encoder/decoder parts). Any installed source→target pair can then run locally; missing packs are also auto-downloaded on first eligible use. Removing a language deletes its three packs; the shared core stays."
            ].join("\n")
        }
    ];

    if (installed.length) {
        sections.push({
            type: "buttons",
            buttons: installed.map(language => ({
                label: `Remove ${shortName(language.label)}`,
                danger: true,
                onPress: () => { void removeFromManager(language.code, language.label); }
            }))
        });
    }

    sections.push({ type: "text", title: "Available languages", text: `${available.length} more languages. Press one to download and install it.` });
    for (let i = 0; i < available.length; i += 4) {
        sections.push({
            type: "buttons",
            buttons: available.slice(i, i + 4).map(language => ({
                label: `Add ${shortName(language.label)} (${language.code})`,
                onPress: () => { void addFromManager(language.code, language.label); }
            }))
        });
    }

    sections.push({
        type: "buttons",
        buttons: [{ label: "Refresh", onPress: () => { void openLocalManager(); } }]
    });
    openPage(sections);
}

async function addFromManager(code: string, label: string) {
    closeManagerPage();
    toast(`Installing ${shortName(label)} for Local TinyTranslate…`);
    try {
        await installLocalLanguage(code);
        toast(`Local ${shortName(label)} installed.`);
    } catch (error) {
        toast(`Install failed: ${errorText(error)}`);
    }
    await openLocalManager();
}

async function removeFromManager(code: string, label: string) {
    closeManagerPage();
    try {
        await removeLocalLanguage(code);
        toast(`Removed local ${shortName(label)} packs.`);
    } catch (error) {
        toast(`Remove failed: ${errorText(error)}`);
    }
    await openLocalManager();
}
