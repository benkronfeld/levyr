import type { NextRequest } from "next/server";

import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { leadCreateSchema, leadListQuerySchema } from "@/lib/leads/schema";
import { createLead, listLeads } from "@/lib/supabase/leads";
import { getList } from "@/lib/supabase/lists";
import { DataError, statusForDataError } from "@/lib/supabase/pg-errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DUPLICATE_EMAIL_MESSAGE = "A lead with this email already exists.";

function logFailure(operation: string, error: unknown): void {
  console.error(
    `${operation} failed:`,
    error instanceof Error ? error.name : "unknown_error",
  );
}

export async function GET(request: NextRequest): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const search = request.nextUrl.searchParams;
  const rawListId = search.get("list_id");
  if (rawListId === null || rawListId.trim() === "") {
    return apiError("list_id_required", 400);
  }

  const parsed = leadListQuerySchema.safeParse({
    list_id: rawListId,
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
    const list = await getList(parsed.data.list_id);
    if (list === null) return apiError("list_not_found", 404);
    if (list.type !== "leads") return apiError("wrong_list_type", 400);

    const page = await listLeads({
      listId: parsed.data.list_id,
      q: parsed.data.q,
      page: parsed.data.page,
      pageSize: parsed.data.page_size,
    });

    return json(page);
  } catch (error) {
    logFailure("GET /api/leads", error);
    return apiError("internal_error", 500);
  }
}

export async function POST(request: Request): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const body = await parseJson(request);
  if (body === null) {
    return apiError("invalid_request", 400, {
      field_errors: { body: "Send a JSON body." },
    });
  }

  const parsed = leadCreateSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const lead = await createLead(parsed.data);
    return json({ lead }, 201);
  } catch (error) {
    if (error instanceof DataError) {
      if (error.code === "duplicate_email") {
        return apiError("duplicate_email", 409, {
          message: DUPLICATE_EMAIL_MESSAGE,
        });
      }
      if (error.code === "invalid_list") {
        return apiError("invalid_list", 400);
      }
      return apiError(error.code, statusForDataError(error.code));
    }
    logFailure("POST /api/leads", error);
    return apiError("internal_error", 500);
  }
}
