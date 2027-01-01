import "server-only";

import { after } from "next/server";

import { ensureCompanies } from "@/lib/companies/ensure";

/**
 * Fills what is missing about companies a write just named, after the response
 * is sent, so the write never waits on it or fails because of it.
 */
export function scheduleCompanyEnsure(names: readonly string[]): void {
  if (names.length === 0) return;
  try {
    after(async () => {
      try {
        await ensureCompanies(names);
      } catch (error) {
        console.error(
          "background company fill failed:",
          error instanceof Error ? error.name : "unknown_error",
        );
      }
    });
  } catch {
    // `after` throws outside a request; the write itself has already succeeded.
    console.error("background company fill could not be scheduled");
  }
}
