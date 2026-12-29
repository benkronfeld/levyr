"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { bannerMessages } from "@/lib/health/banner";
import type { HealthReport } from "@/lib/health/types";

const POLL_INTERVAL_MS = 60_000;

function isReport(value: unknown): value is HealthReport {
  if (typeof value !== "object" || value === null) return false;
  const report = value as Record<string, unknown>;
  return (
    Array.isArray(report.jobs) &&
    Array.isArray(report.mailboxes) &&
    Array.isArray(report.findings)
  );
}

/**
 * Warns above the page when a job has stopped, a mailbox is paused or a safety
 * check failed. Polls while the tab is visible and renders nothing when fine.
 */
export function HealthBanner() {
  const [messages, setMessages] = useState<string[]>([]);
  const pathname = usePathname();

  useEffect(() => {
    let cancelled = false;
    let inFlight = false;

    async function load() {
      if (inFlight || document.visibilityState === "hidden") return;
      inFlight = true;

      try {
        const response = await fetch("/api/health", {
          headers: { Accept: "application/json" },
          cache: "no-store",
        });
        if (!response.ok) return;
        const report: unknown = await response.json();
        if (!cancelled && isReport(report)) setMessages(bannerMessages(report));
      } catch {
        // Keeps the last known state; the next poll retries.
      } finally {
        inFlight = false;
      }
    }

    function loadWhenVisible() {
      if (document.visibilityState === "visible") void load();
    }

    void load();
    const interval = window.setInterval(load, POLL_INTERVAL_MS);
    document.addEventListener("visibilitychange", loadWhenVisible);
    window.addEventListener("focus", loadWhenVisible);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", loadWhenVisible);
      window.removeEventListener("focus", loadWhenVisible);
    };
  }, []);

  // The Health page shows all of this itself.
  if (messages.length === 0 || pathname === "/settings/health") return null;

  return (
    <div
      role="alert"
      className="mb-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-4 py-3 text-sm text-amber-300"
    >
      <span>{messages.join(" ")}</span>
      <Link
        href="/settings/health"
        className="rounded font-medium underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        View health
      </Link>
    </div>
  );
}
