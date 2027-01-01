/**
 * The preview's per-recipient saves outlive their cards, so they are tracked
 * here and Launch waits for them. Client-only.
 */

const inFlight = new Set<Promise<unknown>>();
/** Keys whose latest save failed, as `sequence:recipient:step`. */
const failed = new Set<string>();

export function trackOverrideSave(save: Promise<unknown>): void {
  inFlight.add(save);
  void save.finally(() => inFlight.delete(save)).catch(() => {});
}

export function noteOverrideSave(key: string, saved: boolean): void {
  if (saved) failed.delete(key);
  else failed.add(key);
}

/**
 * Waits for every save. False when one failed; the failure is then forgotten,
 * so a second Launch goes ahead with what the preview shows.
 */
export async function settleOverrideSaves(sequenceId: string): Promise<boolean> {
  while (inFlight.size > 0) await Promise.allSettled([...inFlight]);
  let saved = true;
  for (const key of failed) {
    if (!key.startsWith(`${sequenceId}:`)) continue;
    failed.delete(key);
    saved = false;
  }
  return saved;
}
