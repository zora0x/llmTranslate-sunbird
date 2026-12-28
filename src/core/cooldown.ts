/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 ishizora
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Per-key cooldown gate (no Vencord imports, unit-testable). After a 429 a key is
// gated until its rate-limit window reopens, so callers can skip it and let other
// keys serve a burst instead of hammering a limited one.

export function createCooldownGate() {
    const openAtByKey = new Map<string, number>();

    return {
        // Gate `key` until `untilMs` (epoch ms). Keeps the later of any existing gate.
        set(key: string, untilMs: number) {
            if (untilMs > (openAtByKey.get(key) ?? 0)) openAtByKey.set(key, untilMs);
        },
        // Epoch ms when `key` reopens, or 0 if it was never gated.
        openAt(key: string): number {
            return openAtByKey.get(key) ?? 0;
        }
    };
}
