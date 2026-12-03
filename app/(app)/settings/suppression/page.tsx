import type { Metadata } from "next";

import { SuppressionWorkspace } from "@/components/settings/suppression-workspace";
import { requireOwner } from "@/lib/auth/current-user";
import { sanitizeSearchTerm } from "@/lib/lists/search";
import {
  paginationSchema,
  resolvePageSize,
  type PageSizeOption,
} from "@/lib/pagination";
import { readPreferredPageSize } from "@/lib/pagination-preference";
import {
  suppressionQuerySchema,
  type SuppressionQueryInput,
} from "@/lib/settings/schema";
import { listSuppression } from "@/lib/supabase/suppression";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Suppression" };

type SuppressionPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

type SearchParams = Awaited<SuppressionPageProps["searchParams"]>;

function firstParam(value: string | string[] | undefined): string | undefined {
  const first = Array.isArray(value) ? value[0] : value;
  const trimmed = first?.trim();
  return trimmed ? trimmed : undefined;
}

/** Falls back field by field on a malformed page or over-long search. */
function parseQuery(
  params: SearchParams,
  preferredPageSize: PageSizeOption,
): SuppressionQueryInput {
  const pageSize = resolvePageSize(
    firstParam(params.page_size),
    preferredPageSize,
  );

  const parsed = suppressionQuerySchema.safeParse({
    q: firstParam(params.q),
    page: firstParam(params.page),
    page_size: String(pageSize),
  });
  if (parsed.success) return parsed.data;

  const q = sanitizeSearchTerm(firstParam(params.q) ?? "");
  const paging = paginationSchema.safeParse({
    page: firstParam(params.page),
    page_size: String(pageSize),
  });

  return {
    ...(q === null ? {} : { q }),
    page: paging.success ? paging.data.page : 1,
    page_size: paging.success ? paging.data.page_size : pageSize,
  };
}

export default async function SuppressionPage({
  searchParams,
}: SuppressionPageProps) {
  await requireOwner();

  const [params, preferredPageSize] = await Promise.all([
    searchParams,
    readPreferredPageSize(),
  ]);
  const query = parseQuery(params, preferredPageSize);
  const data = await listSuppression(query);

  return (
    <div className="mx-auto w-full max-w-3xl">
      <SuppressionWorkspace data={data} q={query.q ?? ""} />
    </div>
  );
}
