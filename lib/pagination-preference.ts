import "server-only";

import { cookies } from "next/headers";

import {
  DEFAULT_PAGE_SIZE,
  PAGE_SIZE_COOKIE,
  parsePageSizeOption,
  type PageSizeOption,
} from "@/lib/pagination";

/**
 * The per-page size remembered in the browser cookie. Server pages use it as
 * the default when `?page_size=` is absent, so the choice made on one table
 * applies to the next table without a client-side redirect.
 */
export async function readPreferredPageSize(): Promise<PageSizeOption> {
  const store = await cookies();
  return (
    parsePageSizeOption(store.get(PAGE_SIZE_COOKIE)?.value) ??
    (DEFAULT_PAGE_SIZE as PageSizeOption)
  );
}
