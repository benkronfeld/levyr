"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

import { SpinningMark } from "@/components/common/page-spinner";
import { isPageReady } from "@/lib/splash/page-ready";
import {
  PAGE_MAX_MS,
  PAGE_MIN_MS,
  POLL_MS,
  shouldLeave,
} from "@/lib/splash/timing";

/**
 * Covers the page area after moving to another main section (Dashboard,
 * Network, Outreach, Settings), until it is ready: at least two seconds, at most
 * eight. Moving within a section never shows it.
 */
export function PageLoader() {
  const section = usePathname().split("/")[1];
  const [page, setPage] = useState({ section, visit: 0 });
  const [shown, setShown] = useState(0);

  // Adjusted during the render, so the new page never flashes uncovered.
  if (page.section !== section) {
    setPage({ section, visit: page.visit + 1 });
  }

  const loading = page.visit !== shown;

  useEffect(() => {
    if (!loading) return;
    const started = performance.now();
    const timer = setInterval(() => {
      const waited = performance.now() - started;
      if (shouldLeave(waited, isPageReady(), PAGE_MIN_MS, PAGE_MAX_MS, 0)) {
        setShown(page.visit);
      }
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [loading, page.visit]);

  if (!loading) return null;

  return (
    <div data-page-loader="" className="absolute inset-0 z-30 bg-background">
      <div className="sticky top-0 flex h-screen items-center justify-center">
        <span role="status" className="sr-only">
          Loading
        </span>
        <SpinningMark />
      </div>
    </div>
  );
}
