import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { folderCreateSchema, listQuerySchema } from "@/lib/lists/schema";
import { createFolder, listFolders } from "@/lib/supabase/folders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function internalError(route: string, error: unknown): Response {
  console.error(
    `${route} failed:`,
    error instanceof Error ? error.name : "unknown error",
  );
  return apiError("internal_error", 500);
}

/** GET /api/folders?type=leads|companies */
export async function GET(request: Request): Promise<Response> {
  const denied = await apiOwnerGate();
  if (denied) return denied;

  const params = new URL(request.url).searchParams;
  const parsed = listQuerySchema.safeParse({ type: params.get("type") });
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const folders = await listFolders(parsed.data.type);
    return json({ folders });
  } catch (error) {
    return internalError("GET /api/folders", error);
  }
}

/** POST /api/folders */
export async function POST(request: Request): Promise<Response> {
  const denied = await apiOwnerGate();
  if (denied) return denied;

  const body = await parseJson(request);
  const parsed = folderCreateSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const folder = await createFolder(parsed.data);
    return json({ folder }, 201);
  } catch (error) {
    return internalError("POST /api/folders", error);
  }
}
