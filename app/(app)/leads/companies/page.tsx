import { redirect } from "next/navigation";

import { SidebarSlot } from "@/components/app-shell/sidebar-slot";
import { CompaniesWorkspace } from "@/components/companies/companies-workspace";
import { EmptyState } from "@/components/common/empty-state";
import { ListPanel } from "@/components/lists/list-panel";
import { requireOwner } from "@/lib/auth/current-user";
import { companyListQuerySchema } from "@/lib/companies/schema";
import { resolveSelectedList } from "@/lib/lists/tree";
import { DEFAULT_PAGE_SIZE } from "@/lib/pagination";
import { listCompanies } from "@/lib/supabase/companies";
import { getListTree } from "@/lib/supabase/lists";
import { listTags } from "@/lib/supabase/tags";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function CompaniesPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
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
          <h1 className="text-2xl font-medium tracking-tight text-black">
            Companies
          </h1>
          <EmptyState
            title="No companies lists yet"
            description="Create a list in the sidebar to start adding companies."
          />
        </div>
      </>
    );
  }

  // A missing or stale list id always resolves to a real list URL, so the
  // sidebar, search, and pagination links stay consistent.
  if (requestedId !== selectedList.id) {
    redirect(`/leads/companies?list_id=${selectedList.id}`);
  }

  const rawQ = first(params.q)?.trim().slice(0, 100) ?? undefined;
  const parsed = companyListQuerySchema.safeParse({
    list_id: selectedList.id,
    q: rawQ === "" ? undefined : rawQ,
    page: first(params.page),
    page_size: first(params.page_size),
  });

  const page = parsed.success ? parsed.data.page : 1;
  const pageSize = parsed.success ? parsed.data.page_size : DEFAULT_PAGE_SIZE;
  const q = parsed.success ? (parsed.data.q ?? "") : (rawQ ?? "");

  const [data, allTags] = await Promise.all([
    listCompanies({ listId: selectedList.id, q, page, pageSize }),
    listTags(),
  ]);

  return (
    <CompaniesWorkspace
      tree={tree}
      selectedList={selectedList}
      data={data}
      allTags={allTags}
      q={q}
      pageSize={pageSize}
    />
  );
}
