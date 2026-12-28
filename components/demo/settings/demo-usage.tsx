"use client";

import { LoadingWord } from "@/components/common/loading-word";
import { useEffect, useState } from "react";

import { UsageWorkspace } from "@/components/settings/usage-workspace";
import {
  demoUsageReport,
  parseDemoCredit,
  type DemoCredit,
} from "@/lib/demo/usage";

/** `undefined` while loading, null when the usage could not be read. */
function useDemoCredit(): DemoCredit | null | undefined {
  const [credit, setCredit] = useState<DemoCredit | null>();

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/demo/credit", {
          signal: controller.signal,
          cache: "no-store",
        });
        setCredit(
          response.ok ? parseDemoCredit(await response.json()) : null,
        );
      } catch {
        if (!controller.signal.aborted) setCredit(null);
      }
    }
    void load();
    return () => controller.abort();
  }, []);

  return credit;
}

export function DemoUsagePage() {
  const credit = useDemoCredit();

  return (
    <div className="mx-auto w-full max-w-3xl">
      {credit ? (
        <UsageWorkspace report={demoUsageReport(credit)} />
      ) : (
        <p
          className="py-12 text-center text-sm text-muted-foreground"
          role="status"
        >
          {credit === undefined ? (
            <LoadingWord />
          ) : (
            "Your usage is unavailable right now."
          )}
        </p>
      )}
    </div>
  );
}
