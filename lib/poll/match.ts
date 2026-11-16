/**
 * Enrollment matcher for the reply/bounce poll.
 *
 * Pure module: no environment access, no I/O. Given a classified message and
 * the sent messages for a mailbox, find the enrollment the message belongs to.
 *
 * Rule order (first matching rule wins; the newest `sentAt` wins within a rule):
 *   1. thread id equality
 *   2. In-Reply-To / References contains the sent RFC 822 Message-ID
 *   3. sender email equals the lead email
 *   4. any X-Failed-Recipients address equals the lead email
 *   5. the snippet contains the lead email
 *   6. normalized subject equality
 */

import { normalizeSubject } from "@/lib/gmail/match";

import type { EnrollmentCandidate, MatchEnrollmentInput } from "./types";

const EMAIL_TOKEN =
  /[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;

function header(input: MatchEnrollmentInput, name: string): string {
  const headers = input.headers ?? {};
  const direct = headers[name];
  if (typeof direct === "string") return direct;
  const key = Object.keys(headers).find(
    (candidate) => candidate.toLowerCase() === name,
  );
  return key === undefined ? "" : (headers[key] ?? "");
}

/** Removes the angle brackets that wrap RFC 822 Message-IDs. */
function stripAngles(value: string): string {
  return value.replace(/[<>]/g, "").trim();
}

function lower(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

/** Every email address found in a header value, lowercased. */
function extractAddresses(value: string): string[] {
  return (value.match(EMAIL_TOKEN) ?? []).map((address) => address.toLowerCase());
}

/** Newest first; unparseable timestamps sort last. */
function newestFirst(candidates: EnrollmentCandidate[]): EnrollmentCandidate[] {
  return [...candidates].sort((a, b) => {
    const at = Date.parse(a.sentAt);
    const bt = Date.parse(b.sentAt);
    if (Number.isNaN(at) && Number.isNaN(bt)) return 0;
    if (Number.isNaN(at)) return 1;
    if (Number.isNaN(bt)) return -1;
    return bt - at;
  });
}

export function matchEnrollment(
  input: MatchEnrollmentInput,
  candidates: EnrollmentCandidate[],
): EnrollmentCandidate | null {
  // Only signals that can stop a sequence are matched.
  if (
    input.kind !== "reply" &&
    input.kind !== "bounce" &&
    input.kind !== "unsubscribe"
  ) {
    return null;
  }
  if (candidates.length === 0) return null;

  const ordered = newestFirst(candidates);

  // 1. Same Gmail thread as a message we sent.
  if (input.threadId) {
    const hit = ordered.find(
      (candidate) =>
        candidate.threadId !== null && candidate.threadId === input.threadId,
    );
    if (hit) return hit;
  }

  // 2. Threading headers reference the RFC 822 Message-ID we generated.
  const references = `${header(input, "in-reply-to")} ${header(input, "references")}`.toLowerCase();
  if (references.trim() !== "") {
    const hit = ordered.find((candidate) => {
      const id = stripAngles(candidate.rfc822MessageId ?? "").toLowerCase();
      return id !== "" && references.includes(id);
    });
    if (hit) return hit;
  }

  // 3. The lead replied from the address we wrote to.
  const sender = lower(input.senderEmail);
  if (sender !== "") {
    const hit = ordered.find((candidate) => lower(candidate.leadEmail) === sender);
    if (hit) return hit;
  }

  // 4. A delivery failure lists the address we wrote to.
  const failed = extractAddresses(header(input, "x-failed-recipients"));
  if (failed.length > 0) {
    const hit = ordered.find((candidate) =>
      failed.includes(lower(candidate.leadEmail)),
    );
    if (hit) return hit;
  }

  // 5. The snippet quotes the address we wrote to.
  const snippet = (input.snippet ?? "").toLowerCase();
  if (snippet.trim() !== "") {
    const hit = ordered.find((candidate) => {
      const email = lower(candidate.leadEmail);
      return email !== "" && snippet.includes(email);
    });
    if (hit) return hit;
  }

  // 6. Same normalized subject as a message we sent (case-insensitive).
  const subject = normalizeSubject(input.subject ?? "").toLowerCase();
  if (subject !== "") {
    const hit = ordered.find(
      (candidate) =>
        candidate.renderedSubject !== null &&
        normalizeSubject(candidate.renderedSubject).toLowerCase() === subject,
    );
    if (hit) return hit;
  }

  return null;
}
