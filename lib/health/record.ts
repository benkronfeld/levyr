import "server-only";

import { upsertAppError } from "@/lib/supabase/app-errors";

import type { ErrorScope } from "./types";

export interface AppErrorInput {
  scope: ErrorScope;
  /** A short machine code, for example `gmail_500`. */
  code: string;
  /** A fixed sentence written here in the code, never a caught message. */
  message: string;
  /** Ids, codes and counts only. */
  context?: Record<string, string | number | null | undefined>;
  /** Defaults to `scope:code`; add a record id to count records apart. */
  dedupeKey?: string;
}

/** Drops anything that could carry content or an address. */
function safeContext(
  context: AppErrorInput["context"],
): Record<string, string | number> {
  const safe: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(context ?? {})) {
    if (typeof value === "number") safe[key] = value;
    else if (typeof value === "string" && /^[\w:.-]{1,80}$/.test(value)) {
      safe[key] = value;
    }
  }
  return safe;
}

/** Best effort: logging a failure must never cause one. */
export async function recordAppError(input: AppErrorInput): Promise<void> {
  try {
    const code = input.code.slice(0, 80) || "unknown";
    await upsertAppError({
      dedupeKey: (input.dedupeKey ?? `${input.scope}:${code}`).slice(0, 200),
      scope: input.scope,
      code,
      message: input.message.slice(0, 300),
      context: safeContext(input.context),
    });
  } catch (error) {
    console.error(
      "recordAppError failed:",
      error instanceof Error ? error.name : "unknown error",
    );
  }
}
