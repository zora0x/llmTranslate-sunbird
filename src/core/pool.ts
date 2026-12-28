/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 ishizora
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Pure helper for the round-robin key pool (no Vencord imports, unit-testable).

// Returns the array rotated so it begins at index `start` (wrapping). The
// remaining items follow in order, so callers get "this account first, the rest
// as failover". Safe for empty/single arrays and out-of-range/negative starts.
export function rotate<T>(items: T[], start: number): T[] {
    if (items.length <= 1) return items.slice();
    const s = ((start % items.length) + items.length) % items.length;
    return [...items.slice(s), ...items.slice(0, s)];
}
