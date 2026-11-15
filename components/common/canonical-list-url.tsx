"use client";

import { useEffect } from "react";

/**
 * Writes the resolved list id into the address bar after the server has already
 * rendered that list. We use shallow routing (`history.replaceState`) instead
 * of `router.replace` so the URL becomes canonical without kicking off another
 * server round trip or a re-render. Existing `q`, `page`, and `page_size`
 * params are preserved exactly as they are.
 */
export function CanonicalListUrl({ listId }: { listId: string }) {
  useEffect(() => {
    if (typeof window === "undefined") return;

    const params = new URLSearchParams(window.location.search);
    if (params.get("list_id") === listId) return;

    params.set("list_id", listId);
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}?${params.toString()}`,
    );
  }, [listId]);

  return null;
}
