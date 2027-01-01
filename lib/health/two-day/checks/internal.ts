import "server-only";

import { PHOTOS_BUCKET } from "@/lib/account/photo";
import { DOCUMENTS_BUCKET } from "@/lib/account/schema";
import { findInvariants } from "@/lib/health/invariants";
import { loadHealthReport } from "@/lib/health/report";
import { jobStatus } from "@/lib/health/status";
import { SPEND_WARN_SHARE } from "@/lib/health/thresholds";
import type { JobName } from "@/lib/health/types";
import { getUsageSummary } from "@/lib/supabase/api-usage";
import { listUnresolvedErrors } from "@/lib/supabase/app-errors";
import { getLatestRun } from "@/lib/supabase/cron-runs";
import { loadHealthData, loadResolvedErrorKeys } from "@/lib/supabase/health";
import { getSchemaFacts, listStorageBuckets } from "@/lib/supabase/health-facts";
import { getSettings } from "@/lib/supabase/settings";
import { getWondevBudget } from "@/lib/supabase/wondev-budget";
import { EMAIL_ATTACHMENTS_BUCKET } from "@/lib/uploads/schema";
import { getMonthUsageBar } from "@/lib/usage/month-service";
import {
  buildUsageReport,
  formatShare,
  formatUsd,
  localDate,
  MONTHLY_BUDGET_USD,
  monthStart,
} from "@/lib/usage/report";

import type { Check, CheckOutcome, CheckStatus } from "../types";

import { MIGRATION_VERSIONS } from "./migrations-manifest";

/** The checks that read the app's own database and configuration. */

const DETAIL_MAX = 300;
const ERROR_LIMIT = 1_000;
export const INVARIANT_RECHECK_MS = 2_000;

function outcome(status: CheckStatus, detail: string): CheckOutcome {
  return {
    status,
    detail:
      detail.length > DETAIL_MAX
        ? `${detail.slice(0, DETAIL_MAX - 3)}...`
        : detail,
  };
}

function check(key: string, label: string, run: Check["run"]): Check {
  return { key, label, target: "app", run };
}

function heartbeat(job: JobName, label: string): Check {
  return check(`${job}_heartbeat`, label, async ({ now }) => {
    const [success, failure] = await Promise.all([
      getLatestRun(job, "ok"),
      getLatestRun(job, "error"),
    ]);
    const { state } = jobStatus(job, success, failure, now);
    if (success === null) {
      return outcome(
        "fail",
        state === "never" ? "Has never run." : "Has never succeeded.",
      );
    }
    const minutes = Math.floor(
      (now.getTime() - Date.parse(success.finishedAt ?? success.startedAt)) /
        60_000,
    );
    return outcome(
      state === "ok" ? "pass" : state === "warning" ? "warn" : "fail",
      `Last success ${Math.max(0, minutes)} min ago.`,
    );
  });
}

const invariants = check("invariants", "Safety rules", async ({ now }) => {
  let findings = findInvariants(await loadHealthData(now));
  // A dismissed duplicate send is history and stays dismissed, as in M17.
  if (findings.some((found) => found.code === "duplicate_send")) {
    const closed = await loadResolvedErrorKeys("invariant:duplicate_send:");
    findings = findings.filter(
      (found) => !closed.has(`invariant:${found.code}:${found.recordId}`),
    );
  }
  // A finding must survive a second read, so a race between two jobs never
  // emails anyone.
  if (findings.length > 0) {
    await new Promise((resolve) => setTimeout(resolve, INVARIANT_RECHECK_MS));
    const id = (found: (typeof findings)[number]) =>
      `${found.code}:${found.recordId}`;
    const still = new Set(
      findInvariants(await loadHealthData(new Date())).map(id),
    );
    findings = findings.filter((found) => still.has(id(found)));
  }
  if (findings.length === 0) return outcome("pass", "No findings.");

  const counts = new Map<string, number>();
  for (const { code } of findings) counts.set(code, (counts.get(code) ?? 0) + 1);
  return outcome(
    "fail",
    [...counts].map(([code, count]) => `${code}: ${count}`).join(", "),
  );
});

const queue = check("queue", "Send queue", async ({ now }) => {
  const { dueNow, overdue, stuckSending, afterSendPending, failed } = (
    await loadHealthReport(now)
  ).queue;
  const status =
    overdue > 0 || stuckSending > 0
      ? "fail"
      : afterSendPending > 0 || failed > 0
        ? "warn"
        : "pass";
  return outcome(
    status,
    `Due: ${dueNow}, overdue: ${overdue}, stuck sending: ${stuckSending}, ` +
      `after-send pending: ${afterSendPending}, failed: ${failed}.`,
  );
});

const errors = check(
  "errors",
  "Unresolved errors",
  async ({ lastRunAt }) => {
    // These checks record their own results as errors; counting those here
    // would keep this one warning about itself.
    const open = (await listUnresolvedErrors(ERROR_LIMIT)).filter(
      (error) => (error.scope as string) !== "healthcheck",
    );
    if (open.length === 0) return outcome("pass", "No unresolved errors.");

    let detail = `Unresolved: ${open.length}`;
    if (lastRunAt !== null) {
      const since = Date.parse(lastRunAt);
      const fresh = open.filter(
        (error) => Date.parse(error.firstSeenAt) > since,
      ).length;
      detail += `, new since last run: ${fresh}`;
    }
    return outcome("warn", `${detail}.`);
  },
);

const migrations = check("migrations", "Database migrations", async () => {
  const applied = new Set((await getSchemaFacts()).migrations);
  const expected = new Set(MIGRATION_VERSIONS);
  const missing = MIGRATION_VERSIONS.filter((version) => !applied.has(version));
  const extra = [...applied].filter((version) => !expected.has(version));
  if (missing.length === 0 && extra.length === 0) {
    return outcome("pass", `${expected.size} migrations applied.`);
  }
  const parts = [
    ...(missing.length > 0 ? [`Not applied: ${missing.join(", ")}.`] : []),
    ...(extra.length > 0 ? [`Not in this build: ${extra.join(", ")}.`] : []),
  ];
  // A database ahead of the deploy still works; one behind it may not.
  return outcome(missing.length > 0 ? "fail" : "warn", parts.join(" "));
});

const rowSecurity = check(
  "row_level_security",
  "Row level security",
  async () => {
    const { tablesWithoutRls } = await getSchemaFacts();
    return tablesWithoutRls.length === 0
      ? outcome("pass", "On for every table.")
      : outcome("fail", `Off for: ${tablesWithoutRls.join(", ")}.`);
  },
);

const writeGrants = check("write_grants", "Client write access", async () => {
  const { writeGrants: grants } = await getSchemaFacts();
  return grants.length === 0
    ? outcome("pass", "No write grants to client roles.")
    : outcome("fail", `Write grants: ${grants.join(", ")}.`);
});

const BUCKETS = [
  { id: EMAIL_ATTACHMENTS_BUCKET, public: true },
  { id: DOCUMENTS_BUCKET, public: false },
  { id: PHOTOS_BUCKET, public: false },
];

const storage = check("storage_buckets", "Storage buckets", async () => {
  const found = new Map(
    (await listStorageBuckets()).map((bucket) => [bucket.id, bucket.public]),
  );
  const problems = BUCKETS.flatMap((bucket) => {
    const isPublic = found.get(bucket.id);
    if (isPublic === undefined) return [`${bucket.id} is missing`];
    if (isPublic === bucket.public) return [];
    return [`${bucket.id} is ${isPublic ? "public" : "private"}`];
  });
  return problems.length === 0
    ? outcome("pass", `${BUCKETS.length} buckets present.`)
    : outcome("fail", `${problems.join(", ")}.`);
});

/** Without these the app cannot sign in, send or check replies. */
const REQUIRED_ENV = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "OWNER_EMAIL",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "GOOGLE_REDIRECT_URI",
  "TOKEN_ENCRYPTION_KEY",
  "CRON_SECRET",
  "DEEPSEEK_API_KEY",
  "DEEPSEEK_MODEL",
];

const AI_ENV = ["DEEPSEEK_API_KEY", "DEEPSEEK_MODEL"];

/** Without one of these a single feature is off. */
const FEATURE_ENV = [
  "PIXEL_BASE_URL",
  "WONDEV_API_KEY",
  "TAVILY_API_KEY",
  "MCP_ISSUER_URL",
  "MCP_TOKEN_SIGNING_KEY",
];

const unset = (name: string) => (process.env[name] ?? "").trim() === "";

const environment = check("env_vars", "Environment variables", async () => {
  const required = REQUIRED_ENV.filter(unset);
  const missing = [...required, ...FEATURE_ENV.filter(unset)];
  if (missing.length === 0) return outcome("pass", "All set.");
  // The AI provider's variables would name it on the Health page.
  const named = missing.filter((name) => !AI_ENV.includes(name));
  const detail = [
    ...(named.length < missing.length ? ["AI connection failed."] : []),
    ...(named.length > 0 ? [`Missing: ${named.join(", ")}.`] : []),
  ].join(" ");
  return outcome(required.length > 0 ? "fail" : "warn", detail);
});

/** Spend against a budget, warning from `SPEND_WARN_SHARE`. */
function spendOutcome(spentUsd: number, budgetUsd: number): CheckOutcome {
  const share = spentUsd / budgetUsd;
  return outcome(
    share >= SPEND_WARN_SHARE ? "warn" : "pass",
    `${formatUsd(spentUsd)} of ${formatUsd(budgetUsd)} this month ` +
      `(${formatShare(share)}).`,
  );
}

const spend = check("spend", "Monthly spend", async ({ now }) => {
  const { timezone } = await getSettings();
  const today = localDate(now, timezone);
  const monthRows = await getUsageSummary({
    bucket: "month",
    from: monthStart(today),
    timezone,
  });
  const { totalUsd } = buildUsageReport({ today, monthRows });
  return spendOutcome(totalUsd, MONTHLY_BUDGET_USD);
});

const wondevSpend = check("wondev_spend", "won.dev spend", async () => {
  const budgetUsd = await getWondevBudget();
  if (budgetUsd === null) return outcome("pass", "No budget set.");
  return spendOutcome((await getMonthUsageBar()).used, budgetUsd);
});

const wondevSource = check("wondev_source", "won.dev usage bar", async () => {
  // Reading the balance is free and records no usage.
  const { source } = await getMonthUsageBar();
  return source === "none"
    ? outcome("warn", "Neither a balance nor a budget can be read.")
    : outcome("pass", `Measured against the ${source}.`);
});

export const internalChecks: Check[] = [
  heartbeat("tick", "Sending job"),
  heartbeat("poll", "Reply checking job"),
  invariants,
  queue,
  errors,
  migrations,
  rowSecurity,
  writeGrants,
  storage,
  environment,
  spend,
  wondevSpend,
  wondevSource,
];
