/**
 * Browser-only helpers for the remembered per-page size. Client components
 * call these; no server module imports this file.
 */

import {
  PAGE_SIZE_COOKIE,
  parsePageSizeOption,
  type PageSizeOption,
} from "@/lib/pagination";

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;
const PAGE_SIZE_EVENT = "gatherer:page-size-change";

/** The remembered size, or null when the cookie is absent or not an option. */
export function readRememberedPageSize(): PageSizeOption | null {
  if (typeof document === "undefined") return null;

  const prefix = `${PAGE_SIZE_COOKIE}=`;
  for (const part of document.cookie.split(";")) {
    const entry = part.trim();
    if (!entry.startsWith(prefix)) continue;
    return parsePageSizeOption(decodeURIComponent(entry.slice(prefix.length)));
  }
  return null;
}

/** Remembers a size for every table in this browser and notifies mounted ones. */
export function rememberPageSize(size: PageSizeOption): void {
  if (typeof document === "undefined") return;

  document.cookie =
    `${PAGE_SIZE_COOKIE}=${size}; path=/; max-age=${ONE_YEAR_SECONDS}; samesite=lax`;
  window.dispatchEvent(new Event(PAGE_SIZE_EVENT));
}

/** `useSyncExternalStore` subscription for client-paginated tables. */
export function subscribeToPageSize(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(PAGE_SIZE_EVENT, onStoreChange);
  return () => window.removeEventListener(PAGE_SIZE_EVENT, onStoreChange);
}

/** `useSyncExternalStore` snapshot: the current cookie value (a primitive). */
export function getPageSizeSnapshot(): PageSizeOption | null {
  return readRememberedPageSize();
}

/** During SSR the cookie is unknown; the server page's default applies. */
export function getPageSizeServerSnapshot(): null {
  return null;
}
