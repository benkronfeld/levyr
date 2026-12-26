"use client";

import { LoadingWord } from "@/components/common/loading-word";
import { useEffect, useState } from "react";

import { DemoLoading } from "@/components/demo/demo-loading";
import { UsageWorkspace } from "@/components/settings/usage-workspace";
import { useDemoState } from "@/lib/demo/store";
import {
  demoUsageReport,
  parseDemoCredit,
  type DemoCredit,
} from "@/lib/demo/usage";
import { formatUsd } from "@/lib/usage/report";

/** `undefined` while loading, null when the balance could not be read. */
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
  const state = useDemoState();
  const credit = useDemoCredit();
  const [now] = useState(() => new Date());

  if (state === null) return <DemoLoading />;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8">
      <UsageWorkspace report={demoUsageReport(now, state.settings.timezone)} />
      <p className="text-xs text-muted-foreground">
        The provider figures above are samples, not real calls.
      </p>
      <section aria-labelledby="demo-credit">
        <h2 id="demo-credit" className="text-sm font-medium text-foreground">
          Your chat credit
        </h2>
        <p className="mt-1 text-sm text-muted-foreground" role="status">
          {credit === undefined
            ? <LoadingWord />
            : credit === null
              ? "Your chat credit is unavailable right now."
              : `${formatUsd(credit.remaining_usd)} left of ${formatUsd(credit.limit_usd)} of your demo chat credit (${formatUsd(credit.spent_usd)} used).`}
        </p>
      </section>
    </div>
  );
}
