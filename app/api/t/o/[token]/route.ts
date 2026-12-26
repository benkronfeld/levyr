import { cookies } from "next/headers";

import { isDemo } from "@/lib/demo/mode";
import { recordAppError } from "@/lib/health/record";
import {
  hasOwnerSessionCookie,
  isProbableProxy,
  isValidTrackingToken,
  stripPngSuffix,
} from "@/lib/tracking/pixel";
import { gifResponse } from "@/lib/tracking/gif";
import {
  getMessageByTrackingToken,
  recordOpenEvent,
} from "@/lib/supabase/tracking";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ token: string }>;
}

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 60;

/**
 * Best-effort, per-process limiter keyed by client IP. On Vercel each serverless
 * instance has its own map and cold starts reset it, so this is not a security
 * boundary — it only blunts a single hot client. Over the limit the pixel still
 * returns; the open is simply not written.
 */
const requestsByIp = new Map<string, number[]>();

/** First hop of `x-forwarded-for`, matching the platform's client IP. */
function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for") ?? "";
  const first = forwarded.split(",")[0]?.trim();
  return first && first !== "" ? first : "unknown";
}

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (requestsByIp.get(ip) ?? []).filter(
    (at) => now - at < RATE_WINDOW_MS,
  );

  if (recent.length >= RATE_MAX_REQUESTS) {
    requestsByIp.set(ip, recent);
    return true;
  }

  recent.push(now);
  requestsByIp.set(ip, recent);

  if (requestsByIp.size > 1_000) {
    for (const [key, times] of requestsByIp) {
      if (times.every((at) => now - at >= RATE_WINDOW_MS)) {
        requestsByIp.delete(key);
      }
    }
  }

  return false;
}

/**
 * GET /api/t/o/:token[.png] — the open pixel.
 *
 * Public by design and token-keyed. Every path returns the same 1x1 GIF with
 * `no-store`: unknown, malformed, expired, owner, and rate-limited requests are
 * indistinguishable, so the endpoint never reveals whether a token exists.
 * Only a well-formed token from a non-owner request below the rate limit is
 * looked up and written as an `open` event.
 */
export async function GET(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  // The public demo tracks nothing and has no database.
  if (isDemo()) return gifResponse();

  const { token: rawToken } = await context.params;
  const token = stripPngSuffix(rawToken ?? "");
  if (!isValidTrackingToken(token)) return gifResponse();

  // The owner opening their own sent mail is not a recipient open.
  const cookieStore = await cookies();
  if (hasOwnerSessionCookie(cookieStore.getAll())) return gifResponse();

  if (rateLimited(clientIp(request))) return gifResponse();

  try {
    const message = await getMessageByTrackingToken(token);
    if (message !== null) {
      const probableProxy = isProbableProxy({
        userAgent: request.headers.get("user-agent"),
        purpose:
          request.headers.get("x-purpose") ?? request.headers.get("purpose"),
        sentAt: message.sentAt,
        now: new Date(),
      });

      await recordOpenEvent({
        messageId: message.id,
        enrollmentId: message.enrollmentId,
        probableProxy,
      });
    }
  } catch (error) {
    // Tracking is best-effort; the GIF must always return. Never log the token
    // or any message/enrollment identifier.
    console.error(
      "GET /api/t/o/[token] tracking failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    await recordAppError({
      scope: "pixel",
      code: "open_not_recorded",
      message: "An email open could not be recorded.",
    });
  }

  return gifResponse();
}

/**
 * HEAD /api/t/o/:token[.png] — link checkers and prefetchers probe with HEAD.
 * It returns the GIF and never writes an event.
 */
export async function HEAD(): Promise<Response> {
  return gifResponse();
}
