/**
 * Pure opt-out keyword matcher shared by message classification and the poll.
 *
 * A bare "stop"/"please stop" or an explicit instruction to stop emailing is an
 * opt-out. Ordinary prose that merely contains the word "stop" ("stop by the
 * office", "I had to stop using the other vendor") is not, so a legitimate
 * reply is never misclassified as an unsubscribe and over-suppressed.
 *
 * Mail clients append the quoted original to a reply, and Gmail flattens it
 * into the history snippet ("stop On Thu, Nov 19, 2026 … wrote: …"). The quote
 * is stripped before matching so a bare "stop" survives, while a footer or
 * original text containing "unsubscribe" does not over-suppress a benign reply.
 */

const UNSUBSCRIBE_TEXT = /unsubscribe|opt[ -]?out|remove me|do not email|take me off/i;

const BARE_STOP =
  /^(?:please\s+)?stop\b[\s,!.']*(?:thanks|thank\s+you|please)?[\s,!.']*$/i;

const STOP_EMAILING =
  /\bstop\s+(?:emailing|sending|contacting|messaging|these\s+emails|the\s+emails|your\s+emails)\b/i;

/**
 * The quoted original a mail client appends to a reply. Covers the common Gmail
 * ("On Thu, Nov 19, 2026 at 3:33 AM … wrote:"), Apple Mail ("On Thursday,
 * November 19, 2026 … wrote:"), day-first ("On 19 Nov 2026 … wrote:"), and
 * Outlook ("-----Original Message-----" / "From:") shapes.
 */
const QUOTED_REPLY =
  /\s+(?:On\s+(?:(?:[A-Z][a-z]+),?\s+)?(?:(?:[A-Z][a-z]+\s+\d{1,2},\s+\d{4})|(?:\d{1,2}\s+[A-Z][a-z]+\s+\d{4}))[\s\S]*?\bwrote:|-----Original Message-----|From:\s)[\s\S]*$/i;

/** True when the text asks to stop receiving email. Never throws on empty input. */
export function isUnsubscribeText(text: string): boolean {
  if (typeof text !== "string") return false;
  const value = text.trim();
  if (value === "") return false;

  const withoutQuote = value.replace(QUOTED_REPLY, "").trim();
  if (withoutQuote === "") return false;

  return (
    UNSUBSCRIBE_TEXT.test(withoutQuote) ||
    BARE_STOP.test(withoutQuote) ||
    STOP_EMAILING.test(withoutQuote)
  );
}
