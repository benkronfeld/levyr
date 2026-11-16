import { NextResponse } from "next/server";
import { z } from "zod";

import { apiOwnerGate } from "@/lib/api/owner";
import { apiError } from "@/lib/api/responses";
import { removeSuppression } from "@/lib/supabase/suppression";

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

/** DELETE /api/suppression/:id */
export async function DELETE(
  _request: Request,
  context: RouteContext,
): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const { id } = await context.params;
  if (!ID_SCHEMA.safeParse(id).success) {
    return apiError("suppression_not_found", 404);
  }

  try {
    const removed = await removeSuppression(id);
    if (!removed) return apiError("suppression_not_found", 404);

    return new NextResponse(null, {
      status: 204,
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    logFailure("DELETE /api/suppression/:id", error);
    return apiError("internal_error", 500);
  }
}
