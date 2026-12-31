import "server-only";

import type { CompanyRow } from "@/lib/companies/types";
import type { LeadRow } from "@/lib/leads/types";
import { companyContacts } from "@/lib/profile/contacts";
import {
  companyPopupKey,
  historyStamp,
  type PopupData,
} from "@/lib/profile/popup";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { selectInBatches } from "@/lib/supabase/batch";
import { listLeadsByIds } from "@/lib/supabase/leads";
import {
  httpSources,
  readCompanyPeople,
  readStoredHistories,
  selectAll,
} from "@/lib/supabase/profile";
import { getSettings } from "@/lib/supabase/settings";

interface BioRecord {
  id: string;
  bio_sources: unknown;
  bio_generated_at: string | null;
}

async function readBioRecords(
  table: "leads" | "companies",
  ids: readonly string[],
): Promise<Map<string, BioRecord>> {
  const rows = await selectInBatches<BioRecord>(
    ids,
    "readPopupData.bios",
    (batch, from, to) =>
      supabaseAdmin()
        .from(table)
        .select("id,bio_sources,bio_generated_at")
        .in("id", batch)
        .order("id")
        .range(from, to),
  );
  return new Map(rows.map((row) => [row.id, row]));
}

async function build(
  pageLeads: readonly LeadRow[],
  companies: readonly CompanyRow[],
): Promise<PopupData> {
  const companyPeople = companies.length === 0 ? [] : await readCompanyPeople();
  const matched = companies.map((company) => ({
    company,
    contacts: companyContacts(company.name, companyPeople),
  }));

  const onPage = new Set(pageLeads.map((lead) => lead.id));
  const extraIds = new Set(
    matched.flatMap(({ contacts }) =>
      contacts.map((row) => row.id).filter((id) => !onPage.has(id)),
    ),
  );
  // Page people first: they are prefetched first.
  const leads = [...pageLeads, ...(await listLeadsByIds([...extraIds]))];

  const [lists, leadBios, companyBios, settings, histories] = await Promise.all([
    selectAll<{ id: string; name: string }>("readPopupData.lists", (from, to) =>
      supabaseAdmin()
        .from("lists")
        .select("id,name")
        .order("id")
        .range(from, to),
    ),
    readBioRecords(
      "leads",
      leads.map((lead) => lead.id),
    ),
    readBioRecords(
      "companies",
      companies.flatMap((company) => company.id || []),
    ),
    getSettings(),
    readStoredHistories(leads),
  ]);

  const listNames = new Map(lists.map((list) => [list.id, list.name]));
  const sorted = (ids: readonly string[]) =>
    ids
      .flatMap((id) => {
        const name = listNames.get(id);
        return name === undefined ? [] : [{ id, name }];
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  const base = (ids: readonly string[], bio: BioRecord | undefined) => ({
    list_ids: sorted(ids).map((list) => list.id),
    list_names: sorted(ids).map((list) => list.name),
    bio_sources: httpSources(bio?.bio_sources),
    bio_generated_at: bio?.bio_generated_at ?? null,
    time_zone: settings.timezone,
  });

  const popups: PopupData = {
    people: {},
    leads: {},
    companies: {},
    pending: [],
  };
  for (const lead of leads) {
    const mail = histories.get(lead.id);
    popups.leads[lead.id] = lead;
    popups.people[lead.id] = {
      ...base(lead.list_ids, leadBios.get(lead.id)),
      first_list_id: sorted(lead.list_ids)[0]?.id ?? null,
      history: mail?.history ?? [],
      history_partial: false,
    };
    if (mail !== undefined) {
      popups.pending.push({
        id: lead.id,
        stamp: historyStamp(mail.history, mail.replied_at),
      });
    }
  }
  for (const { company, contacts } of matched) {
    popups.companies[companyPopupKey(company)] = {
      ...base(company.list_ids, companyBios.get(company.id)),
      contacts,
    };
  }
  return popups;
}

/**
 * Everything the popups of one page show, in batched reads. A failure never
 * fails the page: the popups then load on open.
 */
export async function readPopupData(
  leads: readonly LeadRow[],
  companies: readonly CompanyRow[],
): Promise<PopupData | undefined> {
  try {
    return await build(leads, companies);
  } catch (error) {
    console.error(
      "readPopupData failed:",
      error instanceof Error ? error.message : "unknown_error",
    );
    return undefined;
  }
}
