import "server-only";

import { after } from "next/server";

import { fillCompanyFacts } from "@/lib/companies/enrich";
import { ensureCompanies } from "@/lib/companies/ensure";
import { lookupCompanyLogo } from "@/lib/companies/logo-lookup";
import { fillCompanySize } from "@/lib/companies/size";

import { generateCompanyBio, generateLeadBio } from "./service";

/**
 * Runs one bio generation after the response is sent, so adding a person or
 * company never waits on it or fails because of it. One attempt only: the
 * pipeline's paid lookups are never retried.
 */
function schedule(generate: () => Promise<unknown>): void {
  try {
    after(async () => {
      try {
        await generate();
      } catch (error) {
        console.error(
          "background bio failed:",
          error instanceof Error ? error.name : "unknown_error",
        );
      }
    });
  } catch {
    // `after` throws outside a request; the add itself has already succeeded.
    console.error("background bio could not be scheduled");
  }
}

/** Finds the logo for a company card, alongside the bio. */
export function scheduleCompanyLogo(input: {
  name: string;
  website: string | null;
  saved: boolean;
}): void {
  schedule(() => lookupCompanyLogo(input));
}

/** Finds a size left blank on a hand-added company. */
export function scheduleCompanySize(id: string): void {
  schedule(() => fillCompanySize(id));
}

/** Finds an industry or LinkedIn page left blank on a hand-added company. */
export function scheduleCompanyFacts(id: string): void {
  schedule(() => fillCompanyFacts(id));
}

/** Fills what is missing about companies a write just named. */
export function scheduleCompanyEnsure(names: readonly string[]): void {
  if (names.length === 0) return;
  schedule(() => ensureCompanies(names));
}

export function scheduleLeadBio(id: string): void {
  schedule(() => generateLeadBio(id));
}

export function scheduleCompanyBio(id: string): void {
  schedule(() => generateCompanyBio(id));
}
