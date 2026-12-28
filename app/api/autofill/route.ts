import { apiOwnerGate } from "@/lib/api/owner";
import {
  apiError,
  fieldErrors,
  json,
  parseJson,
} from "@/lib/api/responses";
import { autofillBodySchema } from "@/lib/autofill/schema";
import {
  AutofillUnavailableError,
  autofillCompanies,
  autofillLeads,
} from "@/lib/autofill/service";
import { scheduleCompanyEnsure } from "@/lib/bio/schedule";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** POST /api/autofill { kind, ids } */
export async function POST(request: Request): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const parsed = autofillBodySchema.safeParse(await parseJson(request));
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const results =
      parsed.data.kind === "leads"
        ? await autofillLeads(parsed.data.ids)
        : await autofillCompanies(parsed.data.ids);

    if (parsed.data.kind === "leads") {
      scheduleCompanyEnsure(
        results.flatMap((result) => result.values.company ?? []),
      );
    }
    return json({ results });
  } catch (error) {
    if (error instanceof AutofillUnavailableError) {
      return apiError("autofill_unavailable", 503, {
        message: "Autofill is unavailable right now.",
      });
    }

    console.error(
      "POST /api/autofill failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    return apiError("internal_error", 500, {
      message: "Could not autofill. Try again.",
    });
  }
}
