import { NextResponse } from "next/server";
import { z } from "zod";

import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, json, NO_STORE } from "@/lib/api/responses";
import { deleteDocument, documentUrl } from "@/lib/supabase/account";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface Context {
  params: Promise<{ id: string }>;
}

async function handle(
  context: Context,
  operation: string,
  run: (id: string) => Promise<Response | null>,
): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const id = z.uuid().safeParse((await context.params).id);
  if (!id.success) return apiError("document_not_found", 404);

  try {
    return (await run(id.data)) ?? apiError("document_not_found", 404);
  } catch (error) {
    console.error(
      `${operation} /api/profile/documents/:id failed:`,
      error instanceof Error ? error.name : "unknown_error",
    );
    return apiError("internal_error", 500);
  }
}

/** GET — redirects to a short-lived link to the file. */
export function GET(_request: Request, context: Context) {
  return handle(context, "GET", async (id) => {
    const url = await documentUrl(id);
    return url ? NextResponse.redirect(url, { headers: NO_STORE }) : null;
  });
}

export function DELETE(_request: Request, context: Context) {
  return handle(context, "DELETE", async (id) =>
    (await deleteDocument(id)) ? json({ ok: true }) : null,
  );
}
