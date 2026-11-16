import { NextResponse } from "next/server";
import { z } from "zod";

import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { mailboxCapSchema } from "@/lib/settings/schema";
import {
  disconnectMailbox,
  updateMailboxDailyCap,
} from "@/lib/supabase/mailboxes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ID_SCHEMA = z.uuid();

interface RouteContext {
  params: Promise<{ id: string }>;
}

function logFailure(operation: string, error: unknown): void {
  console.error(
    `${operation} failed:`,
    error instanceof Error ? error.name : "unknown_error",
  );
}

/** PATCH /api/mailboxes/:id  { daily_cap } */
export async function PATCH(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const { id } = await context.params;
  if (!ID_SCHEMA.safeParse(id).success) {
    return apiError("mailbox_not_found", 404);
  }

  const body = await parseJson(request);
  if (body === null) {
    return apiError("invalid_request", 400, {
      field_errors: { body: "Send a JSON body." },
    });
  }

  const parsed = mailboxCapSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const mailbox = await updateMailboxDailyCap(id, parsed.data.daily_cap);
    if (mailbox === null) return apiError("mailbox_not_found", 404);
    return json({ mailbox });
  } catch (error) {
    logFailure("PATCH /api/mailboxes/:id", error);
    return apiError("internal_error", 500);
  }
}

/** DELETE /api/mailboxes/:id — soft disconnect (status, pending gap cleared). */
export async function DELETE(
  _request: Request,
  context: RouteContext,
): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const { id } = await context.params;
  if (!ID_SCHEMA.safeParse(id).success) {
    return apiError("mailbox_not_found", 404);
  }

  try {
    const disconnected = await disconnectMailbox(id);
    if (!disconnected) return apiError("mailbox_not_found", 404);

    return new NextResponse(null, {
      status: 204,
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    logFailure("DELETE /api/mailboxes/:id", error);
    return apiError("internal_error", 500);
  }
}
