import { z } from "zod";

import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json } from "@/lib/api/responses";
import { DataError, statusForDataError } from "@/lib/supabase/pg-errors";
import { listInboxReplies } from "@/lib/supabase/inbox";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const QUERY_SCHEMA = z.object({ sequence_id: z.uuid() });

function logFailure(operation: string, error: unknown): void {
  console.error(
    `${operation} failed:`,
    error instanceof Error ? error.name : "unknown_error",
  );
}

/** GET /api/inbox?sequence_id= — inbound replies, newest first. */
export async function GET(request: Request): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const raw = new URL(request.url).searchParams.get("sequence_id");
  let sequenceId: string | null = null;

  if (raw !== null && raw !== "") {
    const parsed = QUERY_SCHEMA.safeParse({ sequence_id: raw });
    if (!parsed.success) {
      return apiError("invalid_request", 400, {
        field_errors: fieldErrors(parsed.error),
      });
    }
    sequenceId = parsed.data.sequence_id;
  }

  try {
    const replies = await listInboxReplies(sequenceId);
    return json({ replies });
  } catch (error) {
    if (error instanceof DataError) {
      return apiError(error.code, statusForDataError(error.code));
    }
    logFailure("GET /api/inbox", error);
    return apiError("internal_error", 500);
  }
}
