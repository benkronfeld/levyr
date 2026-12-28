import { AiProviderError } from "@/lib/ai/deepseek";
import { apiError, json } from "@/lib/api/responses";
import { visitorId } from "@/lib/demo/budget";
import { DemoChatError } from "@/lib/demo/chat-service";
import { isDemo } from "@/lib/demo/mode";
import { demoSummarySchema } from "@/lib/demo/summary-schema";
import { summarizeDemoEmails } from "@/lib/demo/summary-service";
import { visitorHash } from "@/lib/demo/visitor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request): Promise<Response> {
  if (!isDemo()) return new Response(null, { status: 404 });

  // Another site cannot send this type without a preflight, which fails.
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return apiError("invalid_request", 400);
  }

  const parsed = demoSummarySchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) return apiError("invalid_request", 400);

  try {
    return json(
      await summarizeDemoEmails(
        await visitorId(visitorHash(request.headers)),
        parsed.data.emails,
      ),
    );
  } catch (error) {
    // Names only: an error message could echo the emails.
    console.error(
      "POST /api/demo/summary failed:",
      error instanceof DemoChatError || error instanceof AiProviderError
        ? error.name
        : "unknown error",
    );
    return apiError("demo_unavailable", 503);
  }
}
