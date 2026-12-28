/**
 * The demo's conversation timeline. The sample emails have hand-written
 * summaries, matched on a sentence of the body; other emails are summarized by
 * the model and held in the tab until a reload. Client-safe.
 */

import { fallbackSummary, SUMMARY_MAX_WORDS } from "@/lib/profile/summary";
import type { ConversationEntry } from "@/lib/profile/types";

import {
  SUMMARY_BATCH,
  SUMMARY_TEXT_CHARS,
  type DemoSummaryEmail,
} from "./summary-schema";

/** [a sentence of a sample email's body, what that email says]. */
const SAMPLE_SUMMARIES: readonly (readonly [string, string])[] = [
  // The owner's templates.
  [
    "what your team looks for in an intern",
    "Asked for 20 minutes about internships",
  ],
  ["a pointer to the right person", "Followed up, asking for any pointer"],
  ["through the Lehigh alumni network", "Asked a fellow alum for a call"],
  [
    "Do you have fifteen minutes",
    "Asked for fifteen minutes about internships",
  ],
  ["floating this back to the top", "Gently bumped the earlier note"],
  // The contacts' replies.
  ["I have 20 minutes later this week", "Offered 20 minutes later this week"],
  ["send your resume and a couple of times", "Asked for your resume and times"],
  ["What kind of work are you hoping to do", "Asked what summer work you want"],
  [
    "We do not have an opening on my team",
    "No opening, but offered a referral",
  ],
  ["Would Tuesday at 2pm or Thursday", "Proposed Tuesday or Thursday to meet"],
];

/** The written summary of a sample email, or null for any other. */
function sampleSummary(body: string): string | null {
  const text = body.replace(/\s+/g, " ");
  const found = SAMPLE_SUMMARIES.find(([sentence]) => text.includes(sentence));
  return found ? found[1] : null;
}

const GREETING = /^\s*(?:hi|hey|hello|dear)\b[^,\n!]{0,60}[,!]\s*/i;

/**
 * A few words for one email: the sample's summary, else the body's first
 * sentence after the greeting, else the subject.
 */
export function demoSummary(email: { subject: string; text: string }): string {
  const written = sampleSummary(email.text);
  if (written !== null) return written;

  const [first = ""] = email.text.replace(GREETING, "").split(/[.?!\n]/);
  const words = first.split(/\s+/).filter((word) => word !== "");
  return (
    words
      .slice(0, SUMMARY_MAX_WORDS)
      .join(" ")
      .replace(/[,;:]+$/, "") || fallbackSummary(email.subject)
  );
}

/** The model's summaries of this visit, by what was summarized. */
const written = new Map<string, string>();
/** Requests under way, and emails a request returned nothing for. */
const pending = new Map<string, Promise<void>>();
const unanswered = new Set<string>();

const keyOf = (entry: ConversationEntry) => JSON.stringify(asked(entry));

function asked(entry: ConversationEntry): DemoSummaryEmail {
  return {
    from: entry.direction === "inbound" ? "them" : "me",
    subject: entry.subject.slice(0, 200),
    text: entry.text.slice(0, SUMMARY_TEXT_CHARS),
  };
}

/** Entries the model has yet to summarize, newest last, one batch at most. */
export function unsummarized(
  history: readonly ConversationEntry[],
): ConversationEntry[] {
  return history
    .filter(
      (entry) =>
        entry.text.trim() !== "" &&
        sampleSummary(entry.text) === null &&
        !written.has(keyOf(entry)) &&
        !unanswered.has(keyOf(entry)),
    )
    .slice(-SUMMARY_BATCH);
}

/** Each entry with the best summary held, without a request. */
export function withDemoSummaries(
  history: readonly ConversationEntry[],
): ConversationEntry[] {
  return history.map((entry) => ({
    ...entry,
    summary: written.get(JSON.stringify(asked(entry))) ?? demoSummary(entry),
  }));
}

/** Asks for the missing summaries. Any failure leaves the stand-ins. */
export async function fetchDemoSummaries(
  history: readonly ConversationEntry[],
  serverFetch: typeof fetch,
): Promise<void> {
  const missing = unsummarized(history);
  const fresh = missing.filter((entry) => !pending.has(keyOf(entry)));
  if (fresh.length > 0) {
    const request = requestSummaries(fresh, serverFetch).finally(() => {
      for (const entry of fresh) pending.delete(keyOf(entry));
    });
    for (const entry of fresh) pending.set(keyOf(entry), request);
  }
  await Promise.all(missing.map((entry) => pending.get(keyOf(entry))));
}

async function requestSummaries(
  entries: readonly ConversationEntry[],
  serverFetch: typeof fetch,
): Promise<void> {
  let summaries: (string | null)[] = [];
  try {
    const response = await serverFetch("/api/demo/summary", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ emails: entries.map(asked) }),
    });
    if (response.ok) {
      ({ summaries } = (await response.json()) as {
        summaries: (string | null)[];
      });
    }
  } catch {
    // The stand-ins stay.
  }
  entries.forEach((entry, index) => {
    const summary = summaries[index];
    if (summary) written.set(keyOf(entry), summary);
    else unanswered.add(keyOf(entry));
  });
}
