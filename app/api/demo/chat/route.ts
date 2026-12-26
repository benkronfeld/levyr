import { z } from "zod";

import { AiProviderError, type AiErrorKind } from "@/lib/ai/deepseek";
import { apiError, fieldErrors, json } from "@/lib/api/responses";
import { chatRequestSchema } from "@/lib/chat/schema";
import { answerDemoChat, DemoChatError } from "@/lib/demo/chat-service";
import { chatSnapshotSchema } from "@/lib/demo/chat-source";
import { visitorId } from "@/lib/demo/budget";
import { isDemo } from "@/lib/demo/mode";
import { visitorHash } from "@/lib/demo/visitor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_BODY_BYTES = 600_000;

const bodySchema = z.strictObject({
  messages: chatRequestSchema.shape.messages,
  snapshot: chatSnapshotSchema,
});

const AI_ERRORS: Record<AiErrorKind, { code: string; status: number }> = {
  unavailable: { code: "chat_unavailable", status: 503 },
  network: { code: "chat_unreachable", status: 503 },
  auth: { code: "chat_unavailable", status: 503 },
  rate_limited: { code: "chat_rate_limited", status: 429 },
  timeout: { code: "chat_timeout", status: 504 },
  invalid_response: { code: "chat_failed", status: 502 },
};

const CHAT_STATUS: Record<DemoChatError["code"], number> = {
  chat_unavailable: 503,
  demo_credit_exhausted: 402,
  demo_access_blocked: 403,
};

/** The body as JSON, or null when it is too large or unreadable. */
async function readBody(request: Request): Promise<unknown> {
  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) {
    return null;
  }
  try {
    const text = await request.text();
    if (Buffer.byteLength(text) > MAX_BODY_BYTES) return null;
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function POST(request: Request): Promise<Response> {
  if (!isDemo()) return new Response(null, { status: 404 });

  // Another site cannot send this type without a preflight, which fails.
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return apiError("invalid_request", 400);
  }

  const parsed = bodySchema.safeParse(await readBody(request));
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    return json(
      await answerDemoChat({
        inviteId: await visitorId(visitorHash(request.headers)),
        ...parsed.data,
        signal: request.signal,
      }),
    );
  } catch (error) {
    if (error instanceof DemoChatError) {
      return apiError(error.code, CHAT_STATUS[error.code]);
    }
    // Names only: an error message could echo the question or the data.
    console.error(
      "POST /api/demo/chat failed:",
      error instanceof Error ? error.name : "unknown error",
    );
    if (error instanceof AiProviderError) {
      const { code, status } = AI_ERRORS[error.kind];
      return apiError(code, status);
    }
    return apiError("demo_unavailable", 503);
  }
}
