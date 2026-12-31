/** Shapes of the two-day checks (M21). Client-safe. */

export type CheckTarget = "app" | "demo";
export type CheckStatus = "pass" | "warn" | "fail";
export type RunTrigger = "scheduled" | "manual";

export interface CheckOutcome {
  status: CheckStatus;
  /** Safe text only: codes, counts and ids. Never addresses, content or keys. */
  detail: string;
}

export interface CheckContext {
  now: Date;
  /** Origins without a trailing slash. */
  appOrigin: string;
  demoOrigin: string;
  /** The last completed run of either trigger; null before the first. */
  lastRunAt: string | null;
}

/**
 * One check. It must not send email, make a paid lookup, or write to `leads`,
 * `messages` or `enrollments`. The runner times it out and turns a throw into
 * a `fail`.
 */
export interface Check {
  /** `^[a-z0-9_]{1,40}$`, unique within its target. */
  key: string;
  target: CheckTarget;
  label: string;
  run(context: CheckContext): Promise<CheckOutcome>;
}

export interface CheckResult extends CheckOutcome {
  target: CheckTarget;
  key: string;
  label: string;
}

export interface TwoDayReport {
  lastRunAt: string | null;
  /** When the next scheduled run may happen; null before the first one. */
  nextDueAt: string | null;
  results: CheckResult[];
}
