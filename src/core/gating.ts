/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 ishizora
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Pure gating predicates (no Vencord imports). utils.ts/index.tsx wrap these
// with values pulled from settings.

import type { LanguageDecision, ToggleStateMap } from "./types";

export function isExplicitlySet(map: ToggleStateMap, id?: string | null) {
    return !!id && Object.prototype.hasOwnProperty.call(map, id);
}

// Channel override wins over guild; default off unless explicitly enabled.
export function isTranslationEnabled(
    enabledGuilds: ToggleStateMap,
    enabledChannels: ToggleStateMap,
    guildId?: string | null,
    channelId?: string | null
) {
    if (channelId && isExplicitlySet(enabledChannels, channelId)) {
        return !!enabledChannels[channelId];
    }

    if (guildId && isExplicitlySet(enabledGuilds, guildId)) {
        return !!enabledGuilds[guildId];
    }

    return false;
}

export interface OutgoingPreviewOptions {
    translatedLength: number;
    threshold: number;
    detectionDecision: LanguageDecision;
    previewAmbiguous: boolean;
    previewLong: boolean;
}

export function shouldPreviewOutgoing(opts: OutgoingPreviewOptions) {
    if (opts.previewAmbiguous && opts.detectionDecision === "ambiguous") {
        return true;
    }

    if (opts.previewLong && opts.translatedLength >= opts.threshold) {
        return true;
    }

    return false;
}
