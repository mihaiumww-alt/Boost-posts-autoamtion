/** Keeps a minimum gap between requests, and computes backoff delays after throttling. */

export type Sleep = (ms: number) => Promise<void>;
export const realSleep: Sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function createPacer(options: { minIntervalMs: number; sleep: Sleep; now: () => number }) {
  let last = Number.NEGATIVE_INFINITY;
  return {
    async wait() {
      const delay = last + options.minIntervalMs - options.now();
      if (delay > 0) await options.sleep(delay);
      last = options.now();
    },
  };
}

/** 1s, 2s, 4s, ... capped at 60s. */
export function backoffMs(attempt: number, baseMs = 1000, maxMs = 60_000): number {
  return Math.min(maxMs, baseMs * 2 ** attempt);
}
