import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { replyBodySchema, threadIdSchema } from "@/lib/inbox/schema";
import { sendReply } from "@/lib/inbox/reply-service";
import { DataError, statusForDataError } from "@/lib/supabase/pg-errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface ReplyRouteContext {
  params: Promise<{ threadId: string }>;
}

function logFailure(operation: string, error: unknown): void {
  console.error(
    `${operation} failed:`,
    error instanceof Error ? error.name : "unknown_error",
  );
}

/** POST /api/inbox/threads/:threadId/reply — send an HTML reply. */
export async function POST(
  request: Request,
  context: ReplyRouteContext,
): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const { threadId } = await context.params;
  if (!threadIdSchema.safeParse(threadId).success) {
    return apiError("thread_not_found", 404);
  }

  const parsed = replyBodySchema.safeParse(await parseJson(request));
  if (!parsed.success) {
    const fields = fieldErrors(parsed.error);
    return apiError("invalid_reply_body", 400, {
      field_errors:
        Object.keys(fields).length > 0 ? fields : { body: "Write a reply first." },
    });
  }

  try {
    const message = await sendReply(
      threadId,
      parsed.data.body,
      parsed.data.client_token,
      parsed.data.recipients,
    );
    return json({ message });
  } catch (error) {
    if (error instanceof DataError) {
      return apiError(error.code, statusForDataError(error.code));
    }
    logFailure("POST /api/inbox/threads/:threadId/reply", error);
    return apiError("internal_error", 500);
  }
}
