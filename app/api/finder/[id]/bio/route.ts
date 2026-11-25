import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, json } from "@/lib/api/responses";
import { finderLookupIdSchema } from "@/lib/finder/schema";
import { generateFinderBio } from "@/lib/finder/service";
import { DataError, statusForDataError } from "@/lib/supabase/pg-errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

interface RouteContext {
  params: Promise<{ id: string }>;
}

function logFailure(operation: string, error: unknown): void {
  console.error(
    `${operation} failed:`,
    error instanceof Error ? error.name : "unknown_error",
  );
}

/** POST /api/finder/:id/bio */
export async function POST(
  _request: Request,
  context: RouteContext,
): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const { id } = await context.params;
  if (!finderLookupIdSchema.safeParse(id).success) {
    return apiError("lookup_not_found", 404);
  }

  try {
    const { bio, sources } = await generateFinderBio(id);
    return json({ bio, sources });
  } catch (error) {
    if (error instanceof DataError) {
      return apiError(error.code, statusForDataError(error.code));
    }

    logFailure("POST /api/finder/:id/bio", error);
    return apiError("internal_error", 500);
  }
}
