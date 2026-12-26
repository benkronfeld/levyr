import "server-only";

import { createHmac } from "node:crypto";
import { isIPv6 } from "node:net";

import { isLocalDemoStore } from "./local-store";

/**
 * Who is asking, for the demo's per-visitor AI credit: a keyed hash of the
 * network address. The address itself is never stored or logged.
 */

const MIN_SECRET_LENGTH = 32;

/** The first 64 bits of an IPv6 address, which one connection usually owns. */
function ipv6Network(address: string): string {
  const [head, tail] = address.split("::");
  const front = head ? head.split(":") : [];
  const back = tail ? tail.split(":") : [];
  const zeros = Array<string>(Math.max(8 - front.length - back.length, 0)).fill(
    "0",
  );
  return [...front, ...zeros, ...back]
    .slice(0, 4)
    .map((group) => parseInt(group, 16).toString(16))
    .join(":");
}

/**
 * Vercel sets these headers itself, overwriting anything a client sends.
 * Visitors with no readable address share one credit.
 */
export function visitorHash(headers: Headers): string {
  const secret =
    process.env.DEMO_COOKIE_SECRET ||
    // A developer's machine has one visitor and nothing to protect.
    (isLocalDemoStore() ? "local-demo-only-not-a-secret-value" : "");
  if (secret.length < MIN_SECRET_LENGTH) {
    throw new Error("DEMO_COOKIE_SECRET must be at least 32 characters");
  }
  const address =
    headers.get("x-real-ip")?.trim() ||
    headers.get("x-forwarded-for")?.split(",")[0].trim() ||
    "unknown";
  return createHmac("sha256", secret)
    .update(isIPv6(address) ? ipv6Network(address) : address)
    .digest("hex");
}
