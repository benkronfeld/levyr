"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { PrefetchKind } from "next/dist/client/components/router-reducer/router-reducer-types";

/** How often the fetched pages are checked for having gone out of date. */
const CHECK_MS = 20_000;

/**
 * Fetches these pages, data and all, before they are asked for, and keeps them
 * fetched, so moving to one shows it at once. Only a production build does so.
 */
export function usePrefetchPages(hrefs: readonly string[]) {
  const router = useRouter();
  const key = hrefs.join("\n");

  useEffect(() => {
    if (key === "") return;
    let live = true;
    function load(href: string) {
      router.prefetch(href, {
        kind: PrefetchKind.FULL,
        // A save throws the fetched pages away: fetch again.
        onInvalidate: () => {
          if (live) load(href);
        },
      });
    }
    const loadAll = () => key.split("\n").forEach(load);
    loadAll();
    const timer = setInterval(() => {
      if (!document.hidden) loadAll();
    }, CHECK_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [router, key]);
}
