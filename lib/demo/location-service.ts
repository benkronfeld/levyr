import "server-only";

import { completeLocation } from "@/lib/location/complete";

import { reserveBudget } from "./budget";
import { DEMO_MODEL, DemoChatError } from "./chat-service";
import { trackSpend } from "./spend";

/** The app's city completion for what a demo visitor typed, from their credit. */

/** Above what one call can cost at peak prices. */
export const LOCATION_HOLD_USD = 0.005;

export async function completeDemoLocation(
  inviteId: string,
  location: string,
  context: string | null,
): Promise<{ location: string | null }> {
  if (process.env.DEEPSEEK_MODEL !== DEMO_MODEL) {
    throw new DemoChatError("chat_unavailable");
  }
  const hold = await reserveBudget(inviteId, LOCATION_HOLD_USD);
  if (hold.status === "invalid") {
    throw new DemoChatError("demo_access_blocked");
  }
  if (hold.status === "exhausted") {
    throw new DemoChatError("demo_credit_exhausted");
  }

  return {
    location: await trackSpend(hold.charge_id, () =>
      completeLocation(location, { context, unresolved: "keep" }),
    ),
  };
}
