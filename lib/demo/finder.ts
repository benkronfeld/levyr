import "server-only";

import { env } from "@/lib/env";
import type { EmailFinderInput, EmailFinderResult } from "@/lib/finder/types";
import { wondevEmailFinder } from "@/lib/finder/wondev";

import { takeDemoSearch } from "./search-meter";

/** Short of the demo routes' limit, with time left for the research. */
const TIMEOUT_MS = 100_000;

/**
 * The demo's person lookup, on the finder itself and counted against the same
 * limits as a search. Null when there is no key, no answer, or no credit left.
 */
export async function demoFindPerson(
  input: EmailFinderInput,
): Promise<EmailFinderResult | null> {
  if (env.wondevApiKey() === null) return null;
  try {
    await takeDemoSearch();
    return await wondevEmailFinder.find({ ...input, timeoutMs: TIMEOUT_MS });
  } catch {
    return null;
  }
}
