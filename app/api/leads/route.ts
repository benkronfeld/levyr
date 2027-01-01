import type { NextRequest } from "next/server";

import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { AiProviderError } from "@/lib/ai/engine";
import {
  ImportEmptyError,
  ImportUrlError,
} from "@/lib/import/service";
import { leadAutoCreateSchema } from "@/lib/leads/auto-create";
import { addLeadFromIdentifier } from "@/lib/leads/add-service";
import { leadListQuerySchema } from "@/lib/leads/schema";
import { listLeads } from "@/lib/supabase/leads";
import { getList } from "@/lib/supabase/lists";
import { DataError, statusForDataError } from "@/lib/supabase/pg-errors";
import { FindCancelledError, withFindLimit } from "@/lib/progress/limit";
import { withProgress } from "@/lib/progress/report";
import { ProviderError } from "@/lib/providers/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const DUPLICATE_EMAIL_MESSAGE = "A lead with this email already exists.";
const NOT_LINKEDIN_MESSAGE = "Paste a linkedin.com URL.";
const WRONG_KIND_MESSAGE =
  "That looks like a company page. Use a LinkedIn profile URL.";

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

  return withProgress(request, (cancelled) => findContact(request, cancelled));
}

async function findContact(
  request: Request,
  cancelled: AbortSignal,
): Promise<Response> {
  const body = await parseJson(request);
  if (body === null) {
    return apiError("invalid_request", 400, {
      field_errors: { body: "Send a JSON body." },
    });
  }

  const parsed = leadAutoCreateSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  const { full_name, domain, linkedin_url, list_ids, ...typed } = parsed.data;

  try {
    const lead = await withFindLimit(cancelled, () =>
      addLeadFromIdentifier({
      full_name,
      // The schema accepts no body with neither.
      identifier:
        domain !== null
          ? { kind: "domain", domain }
          : { kind: "linkedin", url: linkedin_url! },
      profileUrl: domain !== null ? (linkedin_url ?? undefined) : undefined,
      list_ids,
      typed,
      }),
    );
    return json({ lead }, 201);
  } catch (error) {
    if (error instanceof FindCancelledError) {
      return apiError("find_timed_out", 504);
    }

    if (error instanceof ImportUrlError) {
      if (error.code === "wrong_url_kind") {
        return apiError("wrong_url_kind", 400, {
          message: WRONG_KIND_MESSAGE,
        });
      }
      return apiError("not_linkedin_url", 400, {
        message: NOT_LINKEDIN_MESSAGE,
      });
    }

    if (error instanceof ImportEmptyError) {
      return apiError("import_no_results", 422);
    }

    if (error instanceof ProviderError) {
      if (error.kind === "no_result") {
        return apiError("import_no_results", 422);
      }
      return apiError("import_unavailable", 502);
    }

    if (error instanceof AiProviderError) {
      return apiError("import_unavailable", 502, {
        message: "AI connection failed.",
      });
    }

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
