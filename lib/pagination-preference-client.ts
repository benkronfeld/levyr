/**
 * Browser-only helpers for the remembered per-page size. Client components
 * call these; no server module imports this file.
 */

import {
  PAGE_SIZE_COOKIE,
  SEQUENCE_PAGE_SIZE_COOKIE,
  parsePageSizeOption,
  parseSequencePageSizeOption,
  type PageSizeOption,
  type SequencePageSizeOption,
} from "@/lib/pagination";

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;
const PAGE_SIZE_EVENT = "gatherer:page-size-change";

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;

  const prefix = `${name}=`;
  for (const part of document.cookie.split(";")) {
    const entry = part.trim();
    if (!entry.startsWith(prefix)) continue;
    return decodeURIComponent(entry.slice(prefix.length));
  }
  return null;
}

function writeCookie(name: string, value: number): void {
  if (typeof document === "undefined") return;

  document.cookie =
    `${name}=${value}; path=/; max-age=${ONE_YEAR_SECONDS}; samesite=lax`;
  window.dispatchEvent(new Event(PAGE_SIZE_EVENT));
}

/** The remembered size, or null when the cookie is absent or not an option. */
export function readRememberedPageSize(): PageSizeOption | null {
  return parsePageSizeOption(readCookie(PAGE_SIZE_COOKIE));
}

/** Remembers a size for every table in this browser and notifies mounted ones. */
export function rememberPageSize(size: PageSizeOption): void {
  writeCookie(PAGE_SIZE_COOKIE, size);
}

/** Remembers the All sequences size and notifies that table. */
export function rememberSequencePageSize(size: SequencePageSizeOption): void {
  writeCookie(SEQUENCE_PAGE_SIZE_COOKIE, size);
}

/** `useSyncExternalStore` snapshot for the All sequences size. */
export function getSequencePageSizeSnapshot(): SequencePageSizeOption | null {
  return parseSequencePageSizeOption(readCookie(SEQUENCE_PAGE_SIZE_COOKIE));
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
