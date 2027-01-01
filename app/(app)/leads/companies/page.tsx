import type { Metadata } from "next";

import { SidebarSlot } from "@/components/app-shell/sidebar-slot";
import { CompaniesWorkspace } from "@/components/companies/companies-workspace";
import { CanonicalListUrl } from "@/components/common/canonical-list-url";
import { EmptyState } from "@/components/common/empty-state";
import { DemoCompaniesPage } from "@/components/demo/network/demo-companies-page";
import { ListPanel } from "@/components/lists/list-panel";
import { requireOwner } from "@/lib/auth/current-user";
import { readStoredLogos } from "@/lib/companies/logo-lookup";
import { companyListQuerySchema } from "@/lib/companies/schema";
import { isDemo } from "@/lib/demo/mode";
import { resolveSelectedList } from "@/lib/lists/tree";
import { DEFAULT_PAGE_SIZE } from "@/lib/pagination";
import { listCompanies } from "@/lib/supabase/companies";
import { getListTree } from "@/lib/supabase/lists";
import { readPopupData } from "@/lib/supabase/popup-data";
import { listTags } from "@/lib/supabase/tags";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Companies" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function CompaniesPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  if (isDemo()) return <DemoCompaniesPage />;
  await requireOwner();
  const params = await searchParams;

  const tree = await getListTree("companies");
  const requestedId = first(params.list_id) ?? null;
  const selectedList = resolveSelectedList(tree, requestedId);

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

  // A missing or stale list id renders the first list in the tree directly;
  // CanonicalListUrl then rewrites the address bar without a second request
  // (no server redirect round trip), so the sidebar, search, and pagination
  // links stay consistent.
  const rawQ = first(params.q)?.trim().slice(0, 100) ?? undefined;
  const parsed = companyListQuerySchema.safeParse({
    list_id: selectedList.id,
    q: rawQ === "" ? undefined : rawQ,
    page: first(params.page),
  });

  const page = parsed.success ? parsed.data.page : 1;
  const q = parsed.success ? (parsed.data.q ?? "") : (rawQ ?? "");

  const [data, allTags] = await Promise.all([
    listCompanies({
      listId: selectedList.id,
      q,
      page,
      pageSize: DEFAULT_PAGE_SIZE,
    }),
    listTags(),
  ]);

  const [logos, popups] = await Promise.all([
    readStoredLogos(data.companies),
    readPopupData([], data.companies),
  ]);

  return (
    <>
      <CanonicalListUrl listId={selectedList.id} />
      <CompaniesWorkspace
        key={selectedList.id}
        tree={tree}
        selectedList={selectedList}
        data={{
          ...data,
          logos,
          popups,
        }}
        allTags={allTags}
        q={q}
      />
    </>
  );
}
