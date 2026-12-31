import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({
  env: {
    ownerEmail: () => "owner@example.com",
    googleRedirectUri: () => "https://app.example/api/mailboxes/callback",
    pixelBaseUrl: () => null,
  },
}));
vi.mock("@/lib/gmail/client", () => ({ sendMessage: vi.fn() }));
vi.mock("@/lib/spike/access", () => ({ getMailboxAccess: vi.fn() }));
vi.mock("@/lib/supabase/app-errors", () => ({
  listUnresolvedErrors: vi.fn(),
  markAlerted: vi.fn(),
  resolveAppErrorsByKey: vi.fn(),
}));
vi.mock("@/lib/supabase/mailboxes", () => ({ listMailboxes: vi.fn() }));
vi.mock("./record", () => ({ recordAppError: vi.fn() }));

import { classifyMessage } from "@/lib/gmail/classify";
import { sendMessage } from "@/lib/gmail/client";
import { getMailboxAccess } from "@/lib/spike/access";
import { listUnresolvedErrors, markAlerted } from "@/lib/supabase/app-errors";
import { listMailboxes } from "@/lib/supabase/mailboxes";

import { ALERT_SUBJECT, sendPendingAlerts } from "./alerts";
import { recordAppError } from "./record";
import type { AppError } from "./types";

const NOW = new Date("2026-12-23T12:00:00Z");
const ago = (minutes: number) =>
  new Date(NOW.getTime() - minutes * 60_000).toISOString();

function appError(patch: Partial<AppError> = {}): AppError {
  return {
    id: "1",
    dedupeKey: "job:tick_stale",
    scope: "job",
    code: "tick_stale",
    message: "SECRET stored message",
    context: {},
    occurrences: 1,
    firstSeenAt: ago(60),
    lastSeenAt: ago(1),
    resolvedAt: null,
    acknowledgedAt: null,
    alertedAt: null,
    ...patch,
  };
}

function open(...errors: AppError[]) {
  vi.mocked(listUnresolvedErrors).mockResolvedValue(errors);
}

const sentMime = () =>
  Buffer.from(vi.mocked(sendMessage).mock.calls[0][1], "base64url").toString();

const decodedBody = () => {
  const body = sentMime().split("\r\n\r\n").slice(1).join("\r\n\r\n");
  return /base64/i.test(sentMime())
    ? Buffer.from(body, "base64").toString()
    : body.replace(/=\r\n/g, "").replace(/=3D/g, "=");
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(listMailboxes).mockResolvedValue([
    { id: "a", address: "a@example.com", status: "active" },
    { id: "p", address: "p@example.com", status: "paused" },
    { id: "b", address: "b@example.com", status: "active" },
  ] as never);
  vi.mocked(getMailboxAccess).mockResolvedValue({
    accessToken: "token",
  } as never);
  vi.mocked(sendMessage).mockResolvedValue({ id: "g", threadId: "t" });
});

describe("sendPendingAlerts", () => {
  it("batches due errors into one email and marks them", async () => {
    open(
      appError(),
      appError({
        dedupeKey: "invariant:overdue:m1",
        scope: "invariant",
        code: "overdue",
        context: { recordId: "m1", sequenceId: "s1" },
      }),
    );
    await sendPendingAlerts(NOW);

    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sentMime()).toContain("To: owner@example.com");
    expect(sentMime()).not.toContain("<img");
    expect(decodedBody()).not.toContain("SECRET");
    expect(decodedBody()).toContain(
      "https://app.example/sequences/s1/engagement",
    );
    expect(markAlerted).toHaveBeenCalledWith([
      "job:tick_stale",
      "invariant:overdue:m1",
    ]);
  });

  it.each<[string, Partial<AppError>]>([
    ["acknowledged", { acknowledgedAt: ago(1) }],
    ["alerted within six hours", { alertedAt: ago(300) }],
    ["not an alertable error", { scope: "api", code: "boom" }],
    ["a finding only just seen", { scope: "invariant", firstSeenAt: ago(1) }],
  ])("stays quiet when %s", async (_name, patch) => {
    open(appError(patch));
    await sendPendingAlerts(NOW);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("emails a failing two-day check in fixed words, once", async () => {
    const failing = {
      dedupeKey: "healthcheck:app:migrations",
      scope: "healthcheck",
      code: "app_migrations",
    } as const;
    open(appError(failing));
    await sendPendingAlerts(NOW);
    expect(decodedBody()).toContain(
      "A two-day check failed or needs attention.",
    );
    expect(decodedBody()).toContain("Code: app_migrations");
    expect(decodedBody()).not.toContain("SECRET");

    vi.mocked(sendMessage).mockClear();
    open(appError({ ...failing, alertedAt: ago(3_000) }));
    await sendPendingAlerts(NOW);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("emails stopped two-day checks, and repeats that", async () => {
    open(
      appError({
        dedupeKey: "healthcheck:stale",
        scope: "healthcheck",
        code: "stale",
        alertedAt: ago(361),
      }),
    );
    await sendPendingAlerts(NOW);
    expect(decodedBody()).toContain("The two-day checks have stopped running.");
  });

  it("repeats after six hours", async () => {
    open(appError({ alertedAt: ago(361) }));
    await sendPendingAlerts(NOW);
    expect(sendMessage).toHaveBeenCalledTimes(1);
  });

  it("tries the next active mailbox", async () => {
    open(appError());
    vi.mocked(sendMessage).mockRejectedValueOnce(new Error("500"));
    await sendPendingAlerts(NOW);
    expect(vi.mocked(getMailboxAccess).mock.calls).toEqual([["a"], ["b"]]);
    expect(markAlerted).toHaveBeenCalledTimes(1);
  });

  it("marks nothing when every mailbox fails", async () => {
    open(appError());
    vi.mocked(sendMessage).mockRejectedValue(new Error("down"));
    await sendPendingAlerts(NOW);
    expect(markAlerted).not.toHaveBeenCalled();
    expect(recordAppError).toHaveBeenCalledWith(
      expect.objectContaining({ code: "alert_send_failed" }),
    );
  });

  it("sends once when two runs overlap", async () => {
    open(appError());
    await Promise.all([sendPendingAlerts(NOW), sendPendingAlerts(NOW)]);
    expect(sendMessage).toHaveBeenCalledTimes(1);
  });

  it("is read by the poller as our own mail", async () => {
    open(appError());
    await sendPendingAlerts(NOW);
    const headers = Object.fromEntries(
      sentMime()
        .split("\r\n\r\n")[0]
        .split("\r\n")
        .map((line) => {
          const at = line.indexOf(":");
          return [line.slice(0, at).toLowerCase(), line.slice(at + 2)];
        }),
    );
    expect(headers.subject).toBe(ALERT_SUBJECT);
    // As it arrives in another connected mailbox, without the SENT label.
    const { kind } = classifyMessage({
      message: {
        id: "in",
        threadId: "t2",
        labelIds: ["INBOX"],
        snippet: "",
        headers,
      },
      ownMessageIds: new Set(),
      mailboxAddresses: new Set(["a@example.com"]),
      knownThreadIds: new Set(),
    });
    expect(kind).toBe("own");
  });
});
