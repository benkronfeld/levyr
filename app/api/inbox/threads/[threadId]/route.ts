import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, json } from "@/lib/api/responses";
import { threadIdSchema } from "@/lib/inbox/schema";
import { openThread } from "@/lib/inbox/reply-service";
import {
  countUnreadInboxReplies,
  hideInboxThread,
} from "@/lib/supabase/inbox";
import { DataError, statusForDataError } from "@/lib/supabase/pg-errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface ThreadRouteContext {
  params: Promise<{ threadId: string }>;
}

function logFailure(operation: string, error: unknown): void {
  console.error(
    `${operation} failed:`,
    error instanceof Error ? error.name : "unknown_error",
  );
}

/** GET /api/inbox/threads/:threadId — the live conversation. */
export async function GET(
  _request: Request,
  context: ThreadRouteContext,
): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const { threadId } = await context.params;
  if (!threadIdSchema.safeParse(threadId).success) {
    return apiError("thread_not_found", 404);
  }

  try {
    const view = await openThread(threadId);
    return json(view);
  } catch (error) {
    if (error instanceof DataError) {
      return apiError(error.code, statusForDataError(error.code));
    }
    logFailure("GET /api/inbox/threads/:threadId", error);
    return apiError("internal_error", 500);
  }
}

/** DELETE /api/inbox/threads/:threadId — hide the conversation from the Inbox. */
export async function DELETE(
  request: Request,
  context: ThreadRouteContext,
): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const { threadId } = await context.params;
  if (!threadIdSchema.safeParse(threadId).success) {
    return apiError("thread_not_found", 404);
  }
  const through = Date.parse(
    new URL(request.url).searchParams.get("through") ?? "",
  );
  if (Number.isNaN(through)) return apiError("invalid_request", 400);

  try {
    await hideInboxThread(threadId, new Date(through).toISOString());
    return json({ count: await countUnreadInboxReplies() });
  } catch (error) {
    if (error instanceof DataError) {
      return apiError(error.code, statusForDataError(error.code));
    }
    logFailure("DELETE /api/inbox/threads/:threadId", error);
    return apiError("internal_error", 500);
  }
}
