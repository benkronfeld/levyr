/** The loading screen's timing, in milliseconds. */

/** It stays at least this long, even when the page is ready sooner. */
export const MIN_MS = 4000;
/** It is gone by this long, ready or not. */
export const MAX_MS = 10_000;
export const FADE_MS = 400;
/** How often the page is checked for being ready. */
export const POLL_MS = 150;

/** The same limits for moving between pages inside the app. */
export const PAGE_MIN_MS = 2000;
export const PAGE_MAX_MS = 8000;

/** Whether to start fading out, `waitedMs` after the cover appeared. */
export function shouldLeave(
  waitedMs: number,
  ready: boolean,
  minMs = MIN_MS,
  maxMs = MAX_MS,
  fadeMs = FADE_MS,
): boolean {
  // The fade is part of the maximum.
  return waitedMs >= maxMs - fadeMs || (waitedMs >= minMs && ready);
}
