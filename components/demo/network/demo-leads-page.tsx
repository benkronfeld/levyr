"use client";

import { useSearchParams } from "next/navigation";

import { CanonicalListUrl } from "@/components/common/canonical-list-url";
import { DemoLoading } from "@/components/demo/demo-loading";
import { LeadsWorkspace } from "@/components/leads/leads-workspace";
import {
  leadPageView,
  listTreeView,
  popupView,
} from "@/lib/demo/handlers/network";
import { useDemoState } from "@/lib/demo/store";
import { leadListQuerySchema } from "@/lib/leads/schema";
import { sanitizeSearchTerm } from "@/lib/lists/search";
import { resolveSelectedList } from "@/lib/lists/tree";
import { paginationSchema, resolvePageSize } from "@/lib/pagination";
import { companiesOfLeads } from "@/lib/profile/popup";

import { param, preferredPageSize } from "./query";

/** The same field-by-field fallbacks as the People page. */
function parseQuery(params: URLSearchParams, listId: string | null) {
  const pageSize = resolvePageSize(
    param(params, "page_size"),
    preferredPageSize(),
  );

  if (listId !== null) {
    const parsed = leadListQuerySchema.safeParse({
      list_id: listId,
      q: param(params, "q"),
      page: param(params, "page"),
      page_size: String(pageSize),
    });
    if (parsed.success) {
      return {
        q: parsed.data.q ?? "",
        page: parsed.data.page,
        pageSize: parsed.data.page_size,
      };
    }
  }

  const q = sanitizeSearchTerm(param(params, "q") ?? "") ?? "";
  const paging = paginationSchema.safeParse({
    page: param(params, "page"),
    page_size: String(pageSize),
  });
  return paging.success
    ? { q, page: paging.data.page, pageSize: paging.data.page_size }
    : { q, page: 1, pageSize };
}

export function DemoLeadsPage() {
  const state = useDemoState();
  const params = useSearchParams();
  if (state === null) return <DemoLoading />;

  const tree = listTreeView(state, "leads");
  const selected = resolveSelectedList(tree, param(params, "list_id"));
  const query = parseQuery(params, selected?.id ?? null);

  if (selected === null) {
    return (
      <LeadsWorkspace
        key={`none:${query.q}:${query.page}:${query.pageSize}`}
        tree={tree}
        selectedList={null}
        data={{
          leads: [],
          page: query.page,
          page_size: query.pageSize,
          total: 0,
          total_pages: 0,
        }}
        q={query.q}
        pageSize={query.pageSize}
      />
    );
  }

  const data = leadPageView(state, {
    listId: selected.id,
    q: query.q,
    page: query.page,
    pageSize: query.pageSize,
  });

  return (
    <>
      <CanonicalListUrl listId={selected.id} />
      <LeadsWorkspace
        key={`${selected.id}:${query.q}:${data.page}:${query.pageSize}`}
        tree={tree}
        selectedList={selected}
        data={{
          ...data,
          popups: popupView(
            state,
            data.leads,
            companiesOfLeads(data.leads, data.companies ?? []),
          ),
        }}
        q={query.q}
        pageSize={query.pageSize}
      />
    </>
  );
}
