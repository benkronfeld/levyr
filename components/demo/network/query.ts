import { DEFAULT_PAGE_SIZE, type PageSizeOption } from "@/lib/pagination";
import { readRememberedPageSize } from "@/lib/pagination-preference-client";

/** A query parameter, trimmed; a blank one counts as absent. */
export function param(
  params: URLSearchParams,
  name: string,
): string | undefined {
  return params.get(name)?.trim() || undefined;
}

/** The browser's stand-in for `readPreferredPageSize()`. */
export function preferredPageSize(): PageSizeOption {
  return readRememberedPageSize() ?? (DEFAULT_PAGE_SIZE as PageSizeOption);
}
