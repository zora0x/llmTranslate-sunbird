/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 ishizora
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Tiny concurrency limiter (no Vencord imports, unit-testable). Used to cap how
// many provider requests are in flight at once so a busy channel can't fire a
// burst that instantly trips the provider's rate limit.

export function createLimiter(maxConcurrent: number) {
    let active = 0;
    const queue: Array<() => void> = [];

    const next = () => {
        if (active >= maxConcurrent || queue.length === 0) return;
        active++;
        queue.shift()!();
    };

    return function run<T>(task: () => Promise<T>): Promise<T> {
        return new Promise<T>((resolve, reject) => {
            queue.push(() => {
                task().then(resolve, reject).finally(() => {
                    active--;
                    next();
                });
            });
            next();
        });
    };
}
