import type { Metadata } from "next";

import { CanonicalListUrl } from "@/components/common/canonical-list-url";
import { DemoLeadsPage } from "@/components/demo/network/demo-leads-page";
import { LeadsWorkspace } from "@/components/leads/leads-workspace";
import { requireOwner } from "@/lib/auth/current-user";
import { findCompanyByName } from "@/lib/companies/for-lead";
import { readStoredLogos } from "@/lib/companies/logo-lookup";
import { isDemo } from "@/lib/demo/mode";
import { leadListQuerySchema } from "@/lib/leads/schema";
import type { LeadPage } from "@/lib/leads/types";
import { sanitizeSearchTerm } from "@/lib/lists/search";
import { resolveSelectedList } from "@/lib/lists/tree";
import {
  paginationSchema,
  DEFAULT_PAGE_SIZE,
} from "@/lib/pagination";
import { companiesOfLeads } from "@/lib/profile/popup";
import { listCompaniesByName } from "@/lib/supabase/companies";
import { listLeads } from "@/lib/supabase/leads";
import { getListTree } from "@/lib/supabase/lists";
import { readPopupData } from "@/lib/supabase/popup-data";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Contacts" };

type LeadsPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

type SearchParams = Awaited<LeadsPageProps["searchParams"]>;

interface LeadsQuery {
  q: string;
  page: number;
  pageSize: number;
}

function firstParam(value: string | string[] | undefined): string | undefined {
  const first = Array.isArray(value) ? value[0] : value;
  const trimmed = first?.trim();
  return trimmed ? trimmed : undefined;
}

/**
 * Applies the list query conventions. A malformed paging value or an over-long
 * search falls back field by field rather than failing the whole page.
 */
function parseQuery(
  params: SearchParams,
  listId: string | null,
): LeadsQuery {

  if (listId !== null) {
    const parsed = leadListQuerySchema.safeParse({
      list_id: listId,
      q: firstParam(params.q),
      page: firstParam(params.page),
      page_size: String(DEFAULT_PAGE_SIZE),
    });
    if (parsed.success) {
      return {
        q: parsed.data.q ?? "",
        page: parsed.data.page,
        pageSize: parsed.data.page_size,
      };
    }
  }

  const q = sanitizeSearchTerm(firstParam(params.q) ?? "") ?? "";
  const paging = paginationSchema.safeParse({
    page: firstParam(params.page),
    page_size: String(DEFAULT_PAGE_SIZE),
  });

  if (paging.success) {
    return { q, page: paging.data.page, pageSize: paging.data.page_size };
  }

  return { q, page: 1, pageSize: DEFAULT_PAGE_SIZE };
}

function emptyPage(query: LeadsQuery): LeadPage {
  return {
    leads: [],
    page: query.page,
    page_size: query.pageSize,
    total: 0,
    total_pages: 0,
  };
}

export default async function LeadsPage({ searchParams }: LeadsPageProps) {
  if (isDemo()) return <DemoLeadsPage />;
  await requireOwner();

  const params = await searchParams;
  const tree = await getListTree("leads");
  const requestedId = firstParam(params.list_id) ?? null;
  const selected = resolveSelectedList(tree, requestedId);
  const query = parseQuery(params, selected?.id ?? null);

  // No leads lists exist: show the panel and the "create a list first" state.
  if (selected === null) {
    return (
      <LeadsWorkspace
        key={`none:${query.q}:${query.page}`}
        tree={tree}
        selectedList={null}
        data={emptyPage(query)}
        q={query.q}
      />
    );
  }

  // A missing or stale ?list_id renders the first list in the tree directly;
  // CanonicalListUrl then rewrites the address bar without a second request
  // (no server redirect round trip).
  const data = await listLeads({
    listId: selected.id,
    q: query.q,
    page: query.page,
    pageSize: query.pageSize,
  });

  const companies = await listCompaniesByName(
    data.leads.flatMap((lead) => lead.company ?? []),
  );
  const logos = await readStoredLogos(
    data.leads.flatMap((lead) => {
      if (!lead.company) return [];
      const saved = findCompanyByName(companies, lead.company);
      return [{ name: lead.company, website: saved?.website ?? null }];
    }),
  );

  return (
    <>
      <CanonicalListUrl listId={selected.id} />
      <LeadsWorkspace
        key={`${selected.id}:${query.q}:${data.page}`}
        tree={tree}
        selectedList={selected}
        data={{
          ...data,
          companies,
          logos,
          popups: await readPopupData(
            data.leads,
            companiesOfLeads(data.leads, companies),
          ),
        }}
        q={query.q}
      />
    </>
  );
}
