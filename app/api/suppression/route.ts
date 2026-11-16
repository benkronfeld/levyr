import type { NextRequest } from "next/server";

import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import {
  addSuppression,
  isSuppressed,
  listSuppression,
} from "@/lib/supabase/suppression";
import { suppressionCreateSchema, suppressionQuerySchema } from "@/lib/settings/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DUPLICATE_MESSAGE = "That entry is already on the suppression list.";

function logFailure(operation: string, error: unknown): void {
  console.error(
    `${operation} failed:`,
    error instanceof Error ? error.name : "unknown_error",
  );
}

/** GET /api/suppression?q=&page=&page_size= */
export async function GET(request: NextRequest): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const search = request.nextUrl.searchParams;
  const parsed = suppressionQuerySchema.safeParse({
    q: search.get("q") ?? undefined,
    page: search.get("page") ?? undefined,
    page_size: search.get("page_size") ?? undefined,
  });
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const page = await listSuppression(parsed.data);
    return json(page);
  } catch (error) {
    logFailure("GET /api/suppression", error);
    return apiError("internal_error", 500);
  }
}

/** POST /api/suppression  { email | domain, reason? } */
export async function POST(request: Request): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const body = await parseJson(request);
  if (body === null) {
    return apiError("invalid_request", 400, {
      field_errors: { body: "Send a JSON body." },
    });
  }

  const parsed = suppressionCreateSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    // Exactly one of the two is set; check the matching side before inserting
    // so a duplicate is an explicit 409 rather than a silent no-op.
    const duplicate = await isSuppressed(
      parsed.data.email ?? null,
      parsed.data.domain ?? null,
    );
    if (duplicate) {
      return apiError("duplicate_suppression", 409, {
        message: DUPLICATE_MESSAGE,
      });
    }

    const inserted = await addSuppression(parsed.data);
    if (!inserted) {
      return apiError("duplicate_suppression", 409, {
        message: DUPLICATE_MESSAGE,
      });
    }
    return json({ ok: true }, 201);
  } catch (error) {
    logFailure("POST /api/suppression", error);
    return apiError("internal_error", 500);
  }
}
