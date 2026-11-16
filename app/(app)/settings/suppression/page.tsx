import type { Metadata } from "next";

import { SuppressionWorkspace } from "@/components/settings/suppression-workspace";
import { requireOwner } from "@/lib/auth/current-user";
import { sanitizeSearchTerm } from "@/lib/lists/search";
import { DEFAULT_PAGE_SIZE, paginationSchema } from "@/lib/pagination";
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
function parseQuery(params: SearchParams): SuppressionQueryInput {
  const parsed = suppressionQuerySchema.safeParse({
    q: firstParam(params.q),
    page: firstParam(params.page),
    page_size: firstParam(params.page_size),
  });
  if (parsed.success) return parsed.data;

  const q = sanitizeSearchTerm(firstParam(params.q) ?? "");
  const paging = paginationSchema.safeParse({
    page: firstParam(params.page),
    page_size: firstParam(params.page_size),
  });

  return {
    ...(q === null ? {} : { q }),
    page: paging.success ? paging.data.page : 1,
    page_size: paging.success ? paging.data.page_size : DEFAULT_PAGE_SIZE,
  };
}

export default async function SuppressionPage({
  searchParams,
}: SuppressionPageProps) {
  await requireOwner();

  const query = parseQuery(await searchParams);
  const data = await listSuppression(query);

  return (
    <div className="mx-auto w-full max-w-3xl">
      <SuppressionWorkspace data={data} q={query.q ?? ""} />
    </div>
  );
}
