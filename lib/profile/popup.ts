/**
 * Everything the profile popups show, loaded with the page so they open
 * complete. Pure and client-safe.
 */

import { findCompanyByName, unsavedCompany } from "@/lib/companies/for-lead";
import type { CompanyRow } from "@/lib/companies/types";
import type { LeadRow } from "@/lib/leads/types";

import { normalizeCompanyName } from "./match";
import type { CompanyProfile, ConversationEntry, PersonProfile } from "./types";

export interface PopupData {
  /** Stored history only; `pending` people have replies still in Gmail. */
  people: Record<string, PersonProfile>;
  /** Contact rows, so opening one from a company needs no request. */
  leads: Record<string, LeadRow>;
  companies: Record<string, CompanyProfile>;
  /** People who were emailed, with a stamp that changes when new mail does. */
  pending: { id: string; stamp: string }[];
}

/** A saved company is keyed by id; a stand-in (empty id) by its name. */
export function companyPopupKey(company: { id: string; name: string }): string {
  return company.id !== ""
    ? company.id
    : `name:${normalizeCompanyName(company.name)}`;
}

/** The companies whose popups these people's company cards can open. */
export function companiesOfLeads(
  leads: readonly LeadRow[],
  saved: readonly CompanyRow[],
): CompanyRow[] {
  const found = new Map<string, CompanyRow>();
  for (const lead of leads) {
    if (!lead.company || normalizeCompanyName(lead.company) === "") continue;
    const company =
      findCompanyByName(saved, lead.company) ??
      unsavedCompany(lead.company, lead.email);
    found.set(companyPopupKey(company), company);
  }
  return [...found.values()];
}

export function historyStamp(
  history: readonly ConversationEntry[],
  repliedAt: readonly string[],
): string {
  return [...history.map((entry) => entry.id), ...[...repliedAt].sort()].join();
}
