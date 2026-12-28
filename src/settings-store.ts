import type { PluginSettings } from "./settings";

let currentSettings: PluginSettings | undefined;

export function setCurrentSettings(settings: PluginSettings) {
    currentSettings = settings;
}

export function current(): PluginSettings {
    if (!currentSettings) throw new Error("Settings are not initialized");
    return currentSettings;
}
