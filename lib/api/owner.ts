import { NextResponse } from "next/server";

import { NO_STORE } from "@/lib/api/responses";
import { getOwner } from "@/lib/auth/current-user";

/**
 * Gate for owner-only route handlers: returns a 401 response when the request
 * has no valid owner session, or null when the caller may proceed.
 */
export async function apiOwnerGate(): Promise<Response | null> {
  const owner = await getOwner();
  if (owner !== null) return null;

  return NextResponse.json(
    { error: "unauthorized" },
    { status: 401, headers: NO_STORE },
  );
}
