import { z } from "zod";

import { apiError, fieldErrors, json } from "@/lib/api/responses";
import {
  classifyCompanyIdentifier,
  companyIdentifier,
} from "@/lib/companies/find-schema";
import { visitorId } from "@/lib/demo/budget";
import { findDemoCompany } from "@/lib/demo/company-service";
import {
  DEMO_FIND_STATUS,
  DemoFindError,
} from "@/lib/demo/find-service";
import { isDemo } from "@/lib/demo/mode";
import { visitorHash } from "@/lib/demo/visitor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const optional = (max: number) => z.string().trim().min(1).max(max).nullable();
const bodySchema = z.strictObject({
  name: optional(200),
  email: optional(320),
  job_title: optional(200),
  location: optional(200),
  logo_only: z.boolean(),
  own_website: z.boolean(),
  website: optional(500),
  /** Find company's LinkedIn page, in place of a website. */
  linkedin_url: optional(500).optional(),
  find: z.boolean().optional(),
});

function readIdentifier(
  website: string | null,
  linkedin: string | null | undefined,
) {
  const site = classifyCompanyIdentifier(website ?? "");
  const page = classifyCompanyIdentifier(linkedin ?? "");
  return companyIdentifier({
    domain: site?.kind === "domain" ? site.domain : null,
    linkedin_url: page?.kind === "linkedin" ? page.url : null,
  });
}

export async function POST(request: Request): Promise<Response> {
  if (!isDemo()) return new Response(null, { status: 404 });

  // Another site cannot send this type without a preflight, which fails.
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return apiError("invalid_request", 400);
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const {
      logo_only,
      own_website,
      linkedin_url,
      find,
      ...fields
    } = parsed.data;
    return json(
      await findDemoCompany({
        ...fields,
        inviteId: await visitorId(visitorHash(request.headers)),
        logoOnly: logo_only,
        ownWebsite: own_website,
        identifier: find ? readIdentifier(fields.website, linkedin_url) : null,
      }),
    );
  } catch (error) {
    if (error instanceof DemoFindError) {
      return apiError(error.code, DEMO_FIND_STATUS[error.code]);
    }
    // Names only: an error message could echo what was searched.
    console.error(
      "POST /api/demo/company failed:",
      error instanceof Error ? error.name : "unknown error",
    );
    return apiError("demo_search_unavailable", 503);
  }
}
