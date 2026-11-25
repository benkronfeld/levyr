import { z } from "zod";

import { apiOwnerGate } from "@/lib/api/owner";
import {
  apiError,
  fieldErrors,
  json,
  parseJson,
} from "@/lib/api/responses";
import { bioRequestSchema } from "@/lib/bio/schema";
import { generateLeadBio } from "@/lib/bio/service";
import { DataError, statusForDataError } from "@/lib/supabase/pg-errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ID_SCHEMA = z.uuid();

interface LeadBioRouteContext {
  params: Promise<{ id: string }>;
}

function logFailure(operation: string, error: unknown): void {
  console.error(
    `${operation} failed:`,
    error instanceof Error ? `${error.name}: ${error.message}` : "unknown_error",
  );
}

/** The underlying message is surfaced in development only. */
function devDetail(error: unknown): Record<string, string> | undefined {
  if (process.env.NODE_ENV === "production") return undefined;
  if (!(error instanceof Error) || error.message.trim() === "") return undefined;
  return { message: error.message };
}

/** POST /api/leads/:id/bio */
export async function POST(
  request: Request,
  context: LeadBioRouteContext,
): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const { id } = await context.params;
  if (!ID_SCHEMA.safeParse(id).success) {
    return apiError("lead_not_found", 404);
  }

  const parsed = bioRequestSchema.safeParse((await parseJson(request)) ?? {});
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const result = await generateLeadBio(id, {
      regenerate: parsed.data.regenerate,
    });
    return json(result);
  } catch (error) {
    if (error instanceof DataError) {
      return apiError(error.code, statusForDataError(error.code));
    }

    logFailure("POST /api/leads/:id/bio", error);
    return apiError("internal_error", 500, devDetail(error));
  }
}
