import "server-only";

import { randomBytes } from "node:crypto";

import { TokenCipherError } from "@/lib/crypto/token-cipher";
import { getProfile, listHistory } from "@/lib/gmail/client";
import { GmailApiError, isInvalidGrant } from "@/lib/gmail/errors";
import { isExpiredHistoryError } from "@/lib/gmail/history";
import type { MailboxPublic } from "@/lib/gmail/types";
import { forceMailboxRefresh, getMailboxAccess } from "@/lib/spike/access";
import { listMailboxes } from "@/lib/supabase/mailboxes";
import { listGrants } from "@/lib/supabase/mcp";

import type { Check, CheckContext, CheckOutcome, CheckStatus } from "../types";

/**
 * Mailbox, history-cursor, MCP and public-endpoint checks. Nothing here sends
 * email or moves a cursor. A dead refresh token pauses its mailbox, as it would
 * on any other refresh.
 */

/** Below the runner's 10 s, so a slow call is reported by name. */
const DEADLINE_MS = 8_000;
/** The messages one poll run reads (`app/api/cron/poll`). */
const POLL_MESSAGE_CAP = 50;
const MAX_HISTORY_PAGES = 5;
const DETAIL_MAX = 300;

/** One thing looked at. `note` is safe text, set unless the status is pass. */
interface Finding {
  status: CheckStatus;
  note: string;
}

const PASS: Finding = { status: "pass", note: "" };
const fail = (note: string): Finding => ({ status: "fail", note });
const warn = (note: string): Finding => ({ status: "warn", note });

/** The worst status wins; the problems are listed, else `passed`. */
function outcome(findings: Finding[], passed: string): CheckOutcome {
  const problems = findings.filter((finding) => finding.status !== "pass");
  const status: CheckStatus = problems.some((p) => p.status === "fail")
    ? "fail"
    : problems.length > 0
      ? "warn"
      : "pass";
  const detail =
    problems.length === 0 ? passed : problems.map((p) => p.note).join("; ");
  return { status, detail: detail.slice(0, DETAIL_MAX) };
}

function check(
  key: string,
  label: string,
  run: (context: CheckContext) => Promise<CheckOutcome>,
): Check {
  return {
    key,
    label,
    target: "app",
    async run(context) {
      try {
        return await run(context);
      } catch {
        // The message of a caught error is never safe to show.
        return { status: "fail", detail: "The check could not run." };
      }
    },
  };
}

/* Mailboxes */

function gmailProblem(error: unknown): string {
  if (error instanceof TokenCipherError) return "token unreadable";
  if (isInvalidGrant(error)) return "needs reconnecting";
  if (error instanceof GmailApiError) {
    return error.status === 0 ? "Gmail unreachable" : `Gmail ${error.status}`;
  }
  return "check failed";
}

/** Runs one mailbox's calls under the deadline and turns any throw into text. */
async function onMailbox(
  id: string,
  work: () => Promise<Finding>,
): Promise<Finding> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<Finding>((resolve) => {
    timer = setTimeout(
      () => resolve(fail(`mailbox ${id}: timed out`)),
      DEADLINE_MS,
    );
  });
  try {
    return await Promise.race([
      work().catch((error: unknown) =>
        fail(`mailbox ${id}: ${gmailProblem(error)}`),
      ),
      deadline,
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** A disconnected mailbox was removed on purpose, so it is not checked. */
async function connectedMailboxes(): Promise<MailboxPublic[]> {
  return (await listMailboxes()).filter(
    (mailbox) => mailbox.status !== "disconnected",
  );
}

async function checkConnections(): Promise<CheckOutcome> {
  const mailboxes = await connectedMailboxes();
  if (mailboxes.length === 0) {
    return { status: "warn", detail: "No mailbox is connected." };
  }

  const findings = await Promise.all(
    mailboxes.map(async (mailbox) => {
      if (mailbox.status !== "active") {
        return fail(`mailbox ${mailbox.id}: paused`);
      }
      return onMailbox(mailbox.id, async () => {
        await forceMailboxRefresh(mailbox.id);
        const { accessToken } = await getMailboxAccess(mailbox.id);
        await getProfile(accessToken);
        return PASS;
      });
    }),
  );
  return outcome(findings, `${mailboxes.length} mailbox(es) answered.`);
}

async function historyLag(mailbox: MailboxPublic): Promise<Finding> {
  const cursor = mailbox.history_id;
  if (cursor === null) return fail(`mailbox ${mailbox.id}: no history cursor`);

  const { accessToken } = await getMailboxAccess(mailbox.id);
  let count = 0;
  let pageToken: string | undefined;
  try {
    for (let page = 0; page < MAX_HISTORY_PAGES; page += 1) {
      const result = await listHistory(accessToken, cursor, pageToken);
      count += result.messages.length;
      pageToken = result.nextPageToken;
      if (!pageToken || count > POLL_MESSAGE_CAP) break;
    }
  } catch (error) {
    if (!isExpiredHistoryError(error)) throw error;
    return fail(`mailbox ${mailbox.id}: history cursor expired`);
  }

  if (count <= POLL_MESSAGE_CAP && !pageToken) return PASS;
  // More pages remain, so the count is only a lower bound.
  const size = pageToken ? `at least ${count}` : `${count}`;
  return warn(`mailbox ${mailbox.id}: ${size} messages waiting`);
}

async function checkHistory(): Promise<CheckOutcome> {
  // A paused mailbox is not polled; the connection check reports it.
  const active = (await connectedMailboxes()).filter(
    (mailbox) => mailbox.status === "active",
  );
  const findings = await Promise.all(
    active.map((mailbox) =>
      onMailbox(mailbox.id, () => historyLag(mailbox)),
    ),
  );
  return outcome(findings, `${active.length} cursor(s) within one poll run.`);
}

/* Endpoints, without any credentials */

/** Null when nothing answered in time. */
async function request(
  url: string,
  init: RequestInit = {},
): Promise<Response | null> {
  try {
    return await fetch(url, {
      ...init,
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(DEADLINE_MS),
    });
  } catch {
    return null;
  }
}

function answered(path: string, response: Response | null): string {
  return response === null
    ? `${path} unreachable`
    : `${path} returned ${response.status}`;
}

const PROTECTED = [
  ["POST", "/api/cron/tick"],
  ["POST", "/api/cron/poll"],
  ["POST", "/api/cron/healthcheck"],
  ["GET", "/api/health"],
] as const;

async function checkAuth({ appOrigin }: CheckContext): Promise<CheckOutcome> {
  const findings = await Promise.all(
    PROTECTED.map(async ([method, path]) => {
      const response = await request(`${appOrigin}${path}`, { method });
      return response?.status === 401 ? PASS : fail(answered(path, response));
    }),
  );
  return outcome(findings, `${PROTECTED.length} endpoints refused.`);
}

async function checkPixel({ appOrigin }: CheckContext): Promise<CheckOutcome> {
  const token = randomBytes(24).toString("hex");
  const response = await request(`${appOrigin}/api/t/o/${token}.png`);
  const ok =
    response?.status === 200 &&
    (response.headers.get("content-type") ?? "").startsWith("image/gif");
  const finding = ok
    ? PASS
    : fail(
        response?.status === 200
          ? "pixel did not return a GIF"
          : answered("pixel", response),
      );
  return outcome([finding], "The pixel returned a GIF.");
}

const METADATA = [
  "/.well-known/oauth-authorization-server",
  "/.well-known/oauth-protected-resource",
  "/.well-known/oauth-protected-resource/api/mcp",
] as const;

async function metadataFinding(origin: string, path: string): Promise<Finding> {
  const response = await request(`${origin}${path}`);
  if (response?.status === 503) return warn(`${path} not configured`);
  if (response?.status !== 200) return fail(answered(path, response));
  try {
    const body: unknown = await response.json();
    if (body !== null && typeof body === "object") return PASS;
  } catch {
    // Reported below.
  }
  return fail(`${path} is not JSON`);
}

async function checkMcp({ appOrigin }: CheckContext): Promise<CheckOutcome> {
  const refusal = async (): Promise<Finding> => {
    const response = await request(`${appOrigin}/api/mcp`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    if (response?.status === 401) return PASS;
    if (response?.status === 503) return warn("/api/mcp not configured");
    return fail(answered("/api/mcp", response));
  };

  const findings = await Promise.all([
    ...METADATA.map((path) => metadataFinding(appOrigin, path)),
    refusal(),
  ]);
  return outcome(findings, "Metadata served and the endpoint refused.");
}

async function checkGrants({ now }: CheckContext): Promise<CheckOutcome> {
  const open = (await listGrants()).filter((grant) => grant.revokedAt === null);
  const isExpired = (grant: (typeof open)[number]) =>
    Date.parse(grant.refreshExpiresAt) < now.getTime();
  // An old grant left behind by a reconnect is not a problem while its
  // replacement works.
  const live = new Set(
    open.filter((grant) => !isExpired(grant)).map((grant) => grant.provider),
  );
  const expired = open.filter(
    (grant) => isExpired(grant) && !live.has(grant.provider),
  ).length;
  return expired === 0
    ? { status: "pass", detail: "No expired grants." }
    : { status: "warn", detail: `${expired} expired grant(s) not revoked.` };
}

async function checkPages({ appOrigin }: CheckContext): Promise<CheckOutcome> {
  const ok = ["/", "/login", "/favicon.ico"].map(async (path) => {
    const response = await request(`${appOrigin}${path}`);
    return response?.status === 200 ? PASS : fail(answered(path, response));
  });

  const dashboard = async (): Promise<Finding> => {
    const response = await request(`${appOrigin}/dashboard`);
    const location = response?.headers.get("location");
    const toLogin =
      response !== null &&
      response.status >= 300 &&
      response.status < 400 &&
      !!location &&
      new URL(location, appOrigin).pathname === "/login";
    return toLogin ? PASS : fail(answered("/dashboard", response));
  };

  const findings = await Promise.all([...ok, dashboard()]);
  return outcome(findings, "Public pages answered and /dashboard redirected.");
}

export const externalChecks: Check[] = [
  check("mailboxes", "Mailbox connections", checkConnections),
  check("history_cursor", "Reply polling backlog", checkHistory),
  check("endpoint_auth", "Protected endpoints", checkAuth),
  check("tracking_pixel", "Open tracking pixel", checkPixel),
  check("mcp_endpoint", "MCP endpoint", checkMcp),
  check("mcp_grants", "MCP grants", checkGrants),
  check("public_pages", "Public pages", checkPages),
];
