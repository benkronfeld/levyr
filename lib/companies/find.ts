import "server-only";

import { generateCompanyBio } from "@/lib/bio/service";
import {
  claimSave,
  keepAlive,
  stopIfCancelled,
  withinFindLimit,
} from "@/lib/progress/limit";
import { reportProgress } from "@/lib/progress/report";
import { COMPANY_STAGES } from "@/lib/progress/stages";
import { normalizeCompanyName } from "@/lib/profile/match";
import {
  createCompany,
  getCompany,
  listCompanies,
} from "@/lib/supabase/companies";
import { applyCompanyTags } from "@/lib/import/csv-service";
import { getList } from "@/lib/supabase/lists";
import { DataError } from "@/lib/supabase/pg-errors";
import { withUsageFeature } from "@/lib/usage/context";

import {
  companyIdentifier,
  type CompanyFindInput,
} from "./find-schema";
import { lookupCompanyLogo } from "./logo-lookup";
import {
  foundDetails,
  researchCompany,
  type CompanyResearch,
} from "./research";
import type { CompanyRow } from "./types";

export class DuplicateCompanyError extends Error {}

/**
 * True when the list already holds a company of this name. Every row is read:
 * a text search would miss "Acme, Inc." when "Acme Inc" is typed.
 */
async function isListed(name: string, listId: string): Promise<boolean> {
  const key = normalizeCompanyName(name);
  for (let page = 1; ; page += 1) {
    const { companies } = await listCompanies({
      listId,
      q: "",
      page,
      pageSize: 100,
    });
    if (companies.some((row) => normalizeCompanyName(row.name) === key)) {
      return true;
    }
    if (companies.length < 100) return false;
  }
}

/**
 * Add company: keeps what was typed, researches the blank columns, saves the
 * company into the list, then finds its logo and bio, so the row and popup
 * appear complete.
 */
export async function addCompanyFromIdentifier(
  input: CompanyFindInput,
): Promise<{ company: CompanyRow; found: boolean }> {
  const identifier = companyIdentifier(input);
  if (identifier === null) throw new Error("unclassified company identifier");

  // Refused before anything is paid for.
  const list = await getList(input.list_id);
  if (list === null) throw new DataError("list_not_found");
  if (list.type !== "companies") throw new DataError("invalid_list");
  if (await isListed(input.name, input.list_id)) {
    throw new DuplicateCompanyError();
  }

  stopIfCancelled();
  reportProgress(COMPANY_STAGES.search);
  const typed: CompanyResearch = {
    website: input.domain === null ? null : `https://${input.domain}`,
    location: input.location ?? null,
    industry: input.industry ?? null,
    size: input.size ?? null,
    linkedin_url: input.linkedin_url,
  };
  // With every researched column typed, there is nothing to pay for.
  const complete = Object.values(typed).every(Boolean);
  const found = complete
    ? typed
    : await withUsageFeature("add_company", () =>
        researchCompany({ name: input.name, identifier }),
      );
  const research: CompanyResearch = {
    website: typed.website ?? found.website,
    location: typed.location ?? found.location,
    industry: typed.industry ?? found.industry,
    size: typed.size ?? found.size,
    linkedin_url: typed.linkedin_url ?? found.linkedin_url,
  };
  claimSave();
  const company = await createCompany(
    {
      name: input.name,
      ...research,
      priority: input.priority,
      list_id: input.list_id,
    },
    // The stored logo below is the one shown.
    { resolveLogo: Boolean(research.website) },
  );

  reportProgress(COMPANY_STAGES.finish);
  await applyCompanyTags(company.id, input.tags || null);
  // None of these is worth failing a saved company over.
  const extras = Promise.allSettled([
    company.website
      ? lookupCompanyLogo({
          name: company.name,
          website: company.website,
          saved: true,
          retryMiss: true,
        })
      : null,
    generateCompanyBio(company.id),
  ]);
  // Everything typed: answer now and let the logo and bio follow.
  if (complete) keepAlive(extras);
  else {
    await withinFindLimit(
      extras.then(() => undefined),
      undefined,
    );
  }

  return {
    company: (await getCompany(company.id)) ?? company,
    found: foundDetails(research),
  };
}
