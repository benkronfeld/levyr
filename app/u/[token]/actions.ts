"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { isValidTrackingToken } from "@/lib/tracking/pixel";
import { applyOptOut, getOptOutTarget } from "@/lib/supabase/optout";

/**
 * Bound form action for the public opt-out page.
 *
 * The token is the credential and is re-resolved server-side; the browser
 * cannot ask this action to suppress an arbitrary address. Every path ends in a
 * redirect back to the page, which renders either the confirmed or error state
 * from live data. Failures are logged by name only — never with the token or
 * the recipient.
 */
export async function unsubscribeAction(token: string): Promise<void> {
  const safeToken = typeof token === "string" ? token : "";
  if (!isValidTrackingToken(safeToken)) return;

  const page = `/u/${encodeURIComponent(safeToken)}`;

  let target;
  try {
    target = await getOptOutTarget(safeToken);
  } catch (error) {
    console.error(
      "opt-out lookup failed:",
      error instanceof Error ? error.name : "unknown error",
    );
    redirect(`${page}?error=1`);
  }

  if (target === null) return;

  try {
    await applyOptOut(target);
  } catch (error) {
    console.error(
      "opt-out apply failed:",
      error instanceof Error ? error.name : "unknown error",
    );
    // Suppression is written first. If it landed, the recipient is
    // unsubscribed even though a later step failed; show the confirmed state.
    let suppressed = false;
    try {
      const after = await getOptOutTarget(safeToken);
      suppressed = after?.alreadySuppressed === true;
    } catch {
      // The re-check failed too; keep the error state.
    }
    revalidatePath(page);
    redirect(suppressed ? page : `${page}?error=1`);
  }

  // Revalidate before redirecting to the same URL: a bare redirect to the
  // current path leaves the client router cache showing the confirm state.
  revalidatePath(page);
  redirect(page);
}
