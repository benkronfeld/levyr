/**
 * Pure opt-out keyword matcher shared by message classification and the poll.
 *
 * A bare "stop"/"please stop" or an explicit instruction to stop emailing is an
 * opt-out. Ordinary prose that merely contains the word "stop" ("stop by the
 * office", "I had to stop using the other vendor") is not, so a legitimate
 * reply is never misclassified as an unsubscribe and over-suppressed.
 */

const UNSUBSCRIBE_TEXT = /unsubscribe|opt[ -]?out|remove me|do not email|take me off/i;

const BARE_STOP = /^(?:please\s+)?stop[.!\s]*$/i;

const STOP_EMAILING =
  /\bstop\s+(?:emailing|sending|contacting|messaging|these\s+emails|the\s+emails|your\s+emails)\b/i;

/**
 * The quoted original a mail client appends to a reply. Gmail flattens it into
 * the one-line history snippet, so a reply whose body is just "stop" arrives
 * as "stop On Thu, Nov 19, 2026 at 3:33 AM <…> wrote: …". Strip that quoted
 * tail before testing BARE_STOP; the date-aware marker avoids treating ordinary
 * prose ("stop by the office on Monday") as a quote.
 */
const QUOTED_REPLY =
  /\s+(?:On\s+(?:[A-Z][a-z]{2},?\s+)?[A-Z][a-z]{2}\s+\d{1,2},\s+\d{4}[\s\S]*?\bwrote:|-----Original Message-----|From:\s)[\s\S]*$/i;

/** True when the text asks to stop receiving email. Never throws on empty input. */
export function isUnsubscribeText(text: string): boolean {
  if (typeof text !== "string") return false;
  const value = text.trim();
  if (value === "") return false;
  const withoutQuote = value.replace(QUOTED_REPLY, "").trim();
  return (
    UNSUBSCRIBE_TEXT.test(value) ||
    BARE_STOP.test(withoutQuote) ||
    STOP_EMAILING.test(value)
  );
}
