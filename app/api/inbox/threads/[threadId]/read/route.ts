import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, json } from "@/lib/api/responses";
import { threadIdSchema } from "@/lib/inbox/schema";
import {
  countUnreadInboxReplies,
  markInboxThreadRead,
} from "@/lib/supabase/inbox";
import { DataError, statusForDataError } from "@/lib/supabase/pg-errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface ReadRouteContext {
  params: Promise<{ threadId: string }>;
}

function logFailure(operation: string, error: unknown): void {
  console.error(
    `${operation} failed:`,
    error instanceof Error ? error.name : "unknown_error",
  );
}

/**
 * POST /api/inbox/threads/:threadId/read — mark the conversation read and
 * return the new unread count for the nav badge.
 */
export async function POST(
  _request: Request,
  context: ReadRouteContext,
): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const { threadId } = await context.params;
  if (!threadIdSchema.safeParse(threadId).success) {
    return apiError("thread_not_found", 404);
  }

  try {
    const readAt = await markInboxThreadRead(threadId);
    const count = await countUnreadInboxReplies();
    return json({ count, read_at: readAt });
  } catch (error) {
    if (error instanceof DataError) {
      return apiError(error.code, statusForDataError(error.code));
    }
    logFailure("POST /api/inbox/threads/:threadId/read", error);
    return apiError("internal_error", 500);
  }
}
