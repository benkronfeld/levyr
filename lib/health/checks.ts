import "server-only";

import {
  listUnresolvedErrors,
  resolveAppErrorsByKey,
} from "@/lib/supabase/app-errors";
import { getLatestRun } from "@/lib/supabase/cron-runs";
import { getLastRunAt } from "@/lib/supabase/health-checks";
import {
  countSendFailuresSince,
  loadHealthData,
  loadResolvedErrorKeys,
} from "@/lib/supabase/health";
import { listMailboxes } from "@/lib/supabase/mailboxes";

import { sendPendingAlerts } from "./alerts";
import { MAILBOX_PAUSED_PREFIX, mailboxPausedKey } from "./failures";
import { findInvariants } from "./invariants";
import { recordAppError, type AppErrorInput } from "./record";
import { jobStatus } from "./status";
import { isStale } from "./two-day/schedule";
import { SEND_FAILURE_COUNT, SEND_FAILURE_WINDOW_MS } from "./thresholds";
import type { AppError, JobName } from "./types";

const CHECK_TIMEOUT_MS = 10_000;
const ALERT_TIMEOUT_MS = 20_000;
/** How often an already-open problem is counted again. */
const TOUCH_MS = 60 * 60_000;

const SEND_KEY = "send:repeated_failures";
const STALE_KEY = "healthcheck:stale";

type Open = ReadonlyMap<string, AppError>;

/** Records a problem unless it is already open and was seen recently. */
async function raise(
  open: Open,
  input: AppErrorInput & { dedupeKey: string },
  now: Date,
): Promise<void> {
  const existing = open.get(input.dedupeKey);
  if (
    existing !== undefined &&
    now.getTime() - Date.parse(existing.lastSeenAt) < TOUCH_MS
  ) {
    return;
  }
  await recordAppError(input);
}

async function clear(open: Open, keys: readonly string[]): Promise<void> {
  await resolveAppErrorsByKey(keys.filter((key) => open.has(key)));
}

async function checkOtherJob(job: JobName, open: Open, now: Date) {
  const other: JobName = job === "tick" ? "poll" : "tick";
  const [success, failure] = await Promise.all([
    getLatestRun(other, "ok"),
    getLatestRun(other, "error"),
  ]);
  const { state } = jobStatus(other, success, failure, now);
  const key = `job:${other}_stale`;
  if (state === "alert") {
    await raise(
      open,
      {
        scope: "job",
        code: `${other}_stale`,
        message:
          other === "tick"
            ? "Sending has stopped running."
            : "Reply checking has stopped running.",
        dedupeKey: key,
      },
      now,
    );
  } else if (state === "ok") {
    await clear(open, [key]);
  }
}

/** The two-day checks have their own job, so these two watch it. */
async function checkTwoDayHeartbeat(open: Open, now: Date) {
  if (isStale(await getLastRunAt(), now)) {
    await raise(
      open,
      {
        scope: "healthcheck",
        code: "stale",
        message: "The two-day checks have stopped running.",
        dedupeKey: STALE_KEY,
      },
      now,
    );
  } else {
    await clear(open, [STALE_KEY]);
  }
}

async function checkMailboxes(open: Open, now: Date) {
  const paused = (await listMailboxes()).filter(
    (mailbox) => mailbox.status === "paused",
  );
  const keys = new Set<string>();
  for (const mailbox of paused) {
    const dedupeKey = mailboxPausedKey(mailbox.id);
    keys.add(dedupeKey);
    await raise(
      open,
      {
        scope: "mailbox",
        code: "mailbox_paused",
        message: "A mailbox is paused.",
        context: { mailboxId: mailbox.id },
        dedupeKey,
      },
      now,
    );
  }
  await clear(
    open,
    [...open.keys()].filter(
      (key) => key.startsWith(MAILBOX_PAUSED_PREFIX) && !keys.has(key),
    ),
  );
}

async function checkSendFailures(open: Open, now: Date) {
  const failures = await countSendFailuresSince(
    new Date(now.getTime() - SEND_FAILURE_WINDOW_MS),
  );
  if (failures >= SEND_FAILURE_COUNT) {
    await raise(
      open,
      {
        scope: "send",
        code: "repeated_failures",
        message: "Several emails failed to send in the last hour.",
        context: { failures },
        dedupeKey: SEND_KEY,
      },
      now,
    );
  } else {
    await clear(open, [SEND_KEY]);
  }
}

async function checkInvariants(open: Open, now: Date) {
  const findings = findInvariants(await loadHealthData(now));
  const keys = new Set<string>();
  // A duplicate send is history: once dismissed it must not come back.
  let closed: Set<string> | null = null;

  for (const found of findings) {
    const dedupeKey = `invariant:${found.code}:${found.recordId}`;
    keys.add(dedupeKey);
    if (found.code === "duplicate_send" && !open.has(dedupeKey)) {
      closed ??= await loadResolvedErrorKeys("invariant:duplicate_send:");
      if (closed.has(dedupeKey)) continue;
    }
    await raise(
      open,
      {
        scope: "invariant",
        code: found.code,
        message: found.title,
        context: {
          recordId: found.recordId,
          sequenceId: found.href.split("/")[2],
        },
        dedupeKey,
      },
      now,
    );
  }

  await clear(
    open,
    [...open.values()]
      .filter(
        (error) =>
          error.scope === "invariant" &&
          // Only a person can close a duplicate send.
          error.code !== "duplicate_send" &&
          !keys.has(error.dedupeKey),
      )
      .map((error) => error.dedupeKey),
  );
}

/** Runs one step so that neither a failure nor a hang stops the others. */
async function bounded(
  name: string,
  ms: number,
  step: () => Promise<void>,
): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      step(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("timed out")), ms);
      }),
    ]);
  } catch (error) {
    console.error(
      `health ${name} failed:`,
      error instanceof Error ? error.name : "unknown error",
    );
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Run at the end of a cron job: records findings and stale jobs, and sends
 * alerts. Never throws. The invariants run on the tick only; if the tick
 * stops, the poll reports that instead.
 */
export async function runHealthChecks(job: JobName): Promise<void> {
  const now = new Date();

  await bounded("checks", CHECK_TIMEOUT_MS + 2_000, async () => {
    const open: Open = new Map(
      (await listUnresolvedErrors(1_000)).map((error) => [
        error.dedupeKey,
        error,
      ]),
    );
    const check = (name: string, step: () => Promise<void>) =>
      bounded(name, CHECK_TIMEOUT_MS, step);
    await Promise.all([
      check("job", () => checkOtherJob(job, open, now)),
      check("mailboxes", () => checkMailboxes(open, now)),
      check("send failures", () => checkSendFailures(open, now)),
      check("two-day heartbeat", () => checkTwoDayHeartbeat(open, now)),
      ...(job === "tick"
        ? [check("invariants", () => checkInvariants(open, now))]
        : []),
    ]);
  });

  await bounded("alerts", ALERT_TIMEOUT_MS, () => sendPendingAlerts());
}
