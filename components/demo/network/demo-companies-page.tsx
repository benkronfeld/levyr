"use client";

import { useSearchParams } from "next/navigation";

import { SidebarSlot } from "@/components/app-shell/sidebar-slot";
import { CompaniesWorkspace } from "@/components/companies/companies-workspace";
import { CanonicalListUrl } from "@/components/common/canonical-list-url";
import { EmptyState } from "@/components/common/empty-state";
import { DemoLoading } from "@/components/demo/demo-loading";
import { ListPanel } from "@/components/lists/list-panel";
import { companyListQuerySchema } from "@/lib/companies/schema";
import {
  companyPageView,
  listTreeView,
  popupView,
  tagsView,
} from "@/lib/demo/handlers/network";
import { useDemoState } from "@/lib/demo/store";
import { resolveSelectedList } from "@/lib/lists/tree";
import { resolvePageSize } from "@/lib/pagination";

import { param, preferredPageSize } from "./query";

export function DemoCompaniesPage() {
  const state = useDemoState();
  const params = useSearchParams();
  if (state === null) return <DemoLoading />;

  const tree = listTreeView(state, "companies");
  const selectedList = resolveSelectedList(tree, param(params, "list_id"));

  if (selectedList === null) {
    return (
      <>
        <SidebarSlot>
          <ListPanel
            type="companies"
            basePath="/leads/companies"
            tree={tree}
            selectedListId={null}
          />
        </SidebarSlot>
        <div className="flex flex-col gap-5">
          <h1 className="border-b border-border pb-3 text-2xl font-medium tracking-tight text-foreground">
            Companies
          </h1>
          <EmptyState title="No companies lists yet" />
        </div>
      </>
    );
  }

  const rawQ = param(params, "q")?.slice(0, 100);
  const requestedPageSize = resolvePageSize(
    param(params, "page_size"),
    preferredPageSize(),
  );
  const parsed = companyListQuerySchema.safeParse({
    list_id: selectedList.id,
    q: rawQ,
    page: param(params, "page"),
    page_size: String(requestedPageSize),
  });

  const page = parsed.success ? parsed.data.page : 1;
  const pageSize = parsed.success ? parsed.data.page_size : requestedPageSize;
  const q = parsed.success ? (parsed.data.q ?? "") : (rawQ ?? "");
  const data = companyPageView(state, {
    listId: selectedList.id,
    q,
    page,
    pageSize,
  });

  return (
    <>
      <CanonicalListUrl listId={selectedList.id} />
      <CompaniesWorkspace
        key={`${selectedList.id}:${q}:${data.page}:${data.page_size}`}
        tree={tree}
        selectedList={selectedList}
        data={{ ...data, popups: popupView(state, [], data.companies) }}
        allTags={tagsView(state)}
        q={q}
        pageSize={pageSize}
      />
    </>
  );
}
