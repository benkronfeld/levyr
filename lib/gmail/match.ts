import type { ClassifiedKind, SpikeCandidate } from "./types";

/**
 * Spike-send matcher.
 *
 * Pure module: no environment access, no I/O. Given a classified message and
 * the spike sends we recorded, find the spike it belongs to.
 *
 * Rule order (first hit wins, newest spike wins within a rule):
 *   1. thread id equality
 *   2. x-failed-recipients contains the spike's to_email
 *   3. snippet contains the spike's to_email
 *   4. in-reply-to / references contains the spike's RFC 822 Message-ID
 *   5. normalized subject equality
 */

export interface MatchInput {
  threadId: string | null;
  kind: ClassifiedKind;
  headers: Record<string, string>;
  snippet: string;
}

function header(input: MatchInput, name: string): string {
  const headers = input.headers ?? {};
  const direct = headers[name];
  if (typeof direct === "string") return direct;
  const key = Object.keys(headers).find((candidate) => candidate.toLowerCase() === name);
  return key === undefined ? "" : (headers[key] ?? "");
}

/** Removes the angle brackets Gmail/email headers wrap Message-IDs in. */
function stripAngles(value: string): string {
  return value.replace(/[<>]/g, "").trim();
}

/**
 * Strips repeated leading `re:` / `fwd:` / `fw:` markers (case-insensitive),
 * collapses whitespace, and trims.
 */
export function normalizeSubject(subject: string): string {
  let out = (subject || "").replace(/\s+/g, " ").trim();
  let previous = "";
  while (out !== previous) {
    previous = out;
    out = out.replace(/^(re|fwd|fw)\s*:\s*/i, "").trim();
  }
  return out;
}

export function matchSpike(
  input: MatchInput,
  spikes: SpikeCandidate[],
): SpikeCandidate | null {
  // Only replies and bounces are matched against sends.
  if (input.kind !== "reply" && input.kind !== "bounce") return null;
  if (spikes.length === 0) return null;

  const newestFirst = [...spikes].sort((a, b) => {
    const at = Date.parse(a.created_at);
    const bt = Date.parse(b.created_at);
    if (Number.isNaN(at) && Number.isNaN(bt)) return 0;
    if (Number.isNaN(at)) return 1;
    if (Number.isNaN(bt)) return -1;
    return bt - at;
  });

  // 1. Same thread.
  if (input.threadId) {
    const hit = newestFirst.find(
      (spike) => spike.thread_id !== null && spike.thread_id === input.threadId,
    );
    if (hit) return hit;
  }

  // 2. Delivery failure lists the recipient we wrote to.
  const failed = header(input, "x-failed-recipients").toLowerCase();
  if (failed.trim() !== "") {
    const hit = newestFirst.find((spike) => failed.includes(spike.to_email.toLowerCase()));
    if (hit) return hit;
  }

  // 3. Snippet quotes the recipient we wrote to.
  const snippet = (input.snippet ?? "").toLowerCase();
  if (snippet.trim() !== "") {
    const hit = newestFirst.find((spike) => snippet.includes(spike.to_email.toLowerCase()));
    if (hit) return hit;
  }

  // 4. Threading headers reference the RFC 822 Message-ID we generated.
  const references = `${header(input, "in-reply-to")} ${header(input, "references")}`.toLowerCase();
  if (references.trim() !== "") {
    const hit = newestFirst.find((spike) => {
      const id = stripAngles(spike.rfc822_message_id ?? "").toLowerCase();
      return id !== "" && references.includes(id);
    });
    if (hit) return hit;
  }

  // 5. Same normalized subject.
  const subject = normalizeSubject(header(input, "subject"));
  if (subject !== "") {
    const hit = newestFirst.find(
      (spike) => normalizeSubject(spike.subject) === subject,
    );
    if (hit) return hit;
  }

  return null;
}
