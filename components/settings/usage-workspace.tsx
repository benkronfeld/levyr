import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  formatCount,
  formatShare,
  formatUsd,
  MONTHLY_BUDGET_USD,
  type ProviderUsage,
  type UsageReport,
} from "@/lib/usage/report";
import { cn } from "@/lib/utils";

function count(value: number, singular: string, plural = `${singular}s`) {
  return `${formatCount(value)} ${value === 1 ? singular : plural}`;
}

function providerDetails(usage: ProviderUsage): string {
  switch (usage.provider) {
    case "deepseek":
      return `${count(usage.calls, "call")}, ${formatCount(usage.inputTokens)} input and ${formatCount(usage.outputTokens)} output tokens`;
    case "tavily":
      return `${count(usage.calls, "search", "searches")} (${formatCount(usage.basicSearches)} basic, ${formatCount(usage.advancedSearches)} advanced), ${count(usage.credits, "credit")}`;
    case "generect":
    case "hunter":
      return `${count(usage.calls, "lookup")}, ${count(usage.okCalls, "email")} found`;
  }
}

function BudgetBar({ report }: { report: UsageReport }) {
  const over = report.budgetShare > 1;
  const percent = Math.min(report.budgetShare, 1) * 100;

  return (
    <section aria-label="Monthly budget">
      <p className="text-sm text-muted-foreground">{report.monthLabel}</p>
      <p className="mt-3 flex flex-wrap items-baseline gap-x-2">
        <span
          className={cn(
            "text-2xl font-medium tabular-nums",
            over ? "text-destructive" : "text-foreground",
          )}
        >
          {formatUsd(report.totalUsd)}
        </span>
        <span className="text-sm text-muted-foreground">
          of {formatUsd(MONTHLY_BUDGET_USD)} budget (
          {formatShare(report.budgetShare)}){over ? ", over budget" : ""}
        </span>
      </p>
      <div aria-hidden="true" className="mt-3 h-2 rounded-full bg-secondary">
        <div
          className={cn(
            "h-full rounded-full",
            over ? "bg-destructive" : "bg-brand",
          )}
          style={{ width: `${percent}%` }}
        />
      </div>
    </section>
  );
}

export function UsageWorkspace({ report }: { report: UsageReport }) {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex min-h-[3.0625rem] items-center border-b border-border pb-3">
        <h1 className="text-lg font-medium tracking-tight text-foreground">
          Usage
        </h1>
      </div>

      {report.hasUsage ? (
        <>
          <BudgetBar report={report} />

          <section aria-labelledby="usage-providers" className="flex flex-col gap-3">
            <h2 id="usage-providers" className="text-sm font-medium text-foreground">
              By provider this month
            </h2>
            {/* No outer box: the end cells drop their padding so the text
                lines up with the page heading. */}
            <Table className="[&_td:first-child]:pl-0 [&_td:last-child]:pr-0 [&_th:first-child]:pl-0 [&_th:last-child]:pr-0 [&_tr:hover]:bg-transparent [&_td]:py-3">
              <TableHeader>
                <TableRow>
                  <TableHead>Provider</TableHead>
                  <TableHead>Usage</TableHead>
                  <TableHead className="text-right">Cost</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.providers.map((usage) => (
                  <TableRow key={usage.provider}>
                    <TableCell>{usage.label}</TableCell>
                    <TableCell className="whitespace-normal text-muted-foreground">
                      {providerDetails(usage)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatUsd(usage.costUsd)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter className="bg-transparent">
                <TableRow>
                  <TableCell colSpan={2}>Total</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatUsd(report.totalUsd)}
                  </TableCell>
                </TableRow>
              </TableFooter>
            </Table>
          </section>
        </>
      ) : (
        <p className="py-12 text-center text-sm font-medium text-foreground">
          No usage yet
        </p>
      )}
    </div>
  );
}
