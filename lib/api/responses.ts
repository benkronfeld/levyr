import { NextResponse } from "next/server";
import type { ZodError } from "zod";

/** Every route response disables caching. */
export const NO_STORE = { "cache-control": "no-store" } as const;

/** Standard error body shape returned by the API routes. */
export interface ApiErrorBody {
  error: string;
  message?: string;
  field_errors?: Record<string, string>;
}

/** JSON response with no-store caching. */
export function json(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, { status, headers: NO_STORE });
}

/**
 * Error response: `{ error: code }` plus any extra fields (message,
 * field_errors, context).
 */
export function apiError(
  code: string,
  status: number,
  extra?: Record<string, unknown>,
): NextResponse {
  return json({ error: code, ...(extra ?? {}) }, status);
}

/** Parses a JSON body; malformed or empty input returns null. */
export async function parseJson(request: Request): Promise<unknown | null> {
  try {
    return (await request.json()) as unknown;
  } catch {
    return null;
  }
}

/**
 * First message per top-level field, keyed by the first path segment. Zod's
 * flatten() already groups nested issues under their top-level key.
 */
export function fieldErrors(error: ZodError): Record<string, string> {
  const flattened = error.flatten();
  const result: Record<string, string> = {};

  for (const [key, messages] of Object.entries(flattened.fieldErrors)) {
    if (Array.isArray(messages) && messages.length > 0) {
      result[key] = messages[0];
    }
  }

  return result;
}
