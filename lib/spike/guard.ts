import "server-only";

import { cookies } from "next/headers";

import { SPIKE_COOKIE, verifyGateToken } from "@/lib/crypto/spike-gate";
import { env } from "@/lib/env";

const NO_STORE = { "cache-control": "no-store" } as const;

/**
 * True when the spike tools may be used for this request. The gate cookie is a
 * signed token; its presence alone is not enough.
 */
export async function isSpikeUnlocked(): Promise<boolean> {
  try {
    const store = await cookies();
    const token = store.get(SPIKE_COOKIE)?.value;
    if (!token) return false;

    const verified = await verifyGateToken(token, env.cronSecret());
    return verified === true;
  } catch {
    return false;
  }
}

/** Standard response for every gated route when the gate cookie is absent. */
export function lockedResponse(): Response {
  return Response.json({ error: "locked" }, { status: 401, headers: NO_STORE });
}
