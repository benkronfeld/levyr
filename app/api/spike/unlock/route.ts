import { NextResponse } from "next/server";

import { apiOwnerGate } from "@/lib/api/owner";
import {
  issueGateToken,
  secretsEqual,
  SPIKE_COOKIE,
  SPIKE_COOKIE_MAX_AGE_SECONDS,
} from "@/lib/crypto/spike-gate";
import { env } from "@/lib/env";
import { unlockSchema } from "@/lib/spike/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "cache-control": "no-store" } as const;

const WINDOW_MS = 60_000;
const MAX_ATTEMPTS = 5;

const attempts = new Map<string, number[]>();

function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for") ?? "";
  const first = forwarded.split(",")[0]?.trim();
  return first && first !== "" ? first : "unknown";
}

/** Best-effort, per-process limiter; not a security boundary on its own. */
function rateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (attempts.get(ip) ?? []).filter((at) => now - at < WINDOW_MS);

  if (recent.length >= MAX_ATTEMPTS) {
    attempts.set(ip, recent);
    return true;
  }

  recent.push(now);
  attempts.set(ip, recent);

  if (attempts.size > 1000) {
    for (const [key, times] of attempts) {
      if (times.every((at) => now - at >= WINDOW_MS)) attempts.delete(key);
    }
  }

  return false;
}

async function attachGateCookie(response: NextResponse): Promise<NextResponse> {
  const token = await issueGateToken(env.cronSecret());
  response.cookies.set({
    name: SPIKE_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    secure: env.isProduction(),
    path: "/",
    maxAge: SPIKE_COOKIE_MAX_AGE_SECONDS,
  });
  return response;
}

export async function POST(request: Request): Promise<Response> {
  const denied = await apiOwnerGate();
  if (denied !== null) return denied;

  const ip = clientIp(request);
  if (rateLimited(ip)) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429, headers: NO_STORE });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_request" }, { status: 400, headers: NO_STORE });
  }

  const parsed = unlockSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400, headers: NO_STORE });
  }

  const secret = env.cronSecret();
  const ok = await secretsEqual(parsed.data.key, secret);
  if (ok !== true) {
    return NextResponse.json({ error: "locked" }, { status: 401, headers: NO_STORE });
  }

  const response = NextResponse.json({ ok: true }, { headers: NO_STORE });
  return attachGateCookie(response);
}
