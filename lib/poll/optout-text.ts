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
 * is split off before matching so a bare "stop" survives, while a quoted footer
 * containing "unsubscribe" does not over-suppress a benign reply. A
 * bottom-posted "stop" line after the quote is still recognized.
 */

const UNSUBSCRIBE_TEXT =
  /unsubscribe|opt[ -]?out|opt\s+me\s+out|remove me|take me off/i;

const DO_NOT_CONTACT =
  /\b(?:do\s+not|don'?t|dont|never)\s+(?:email|contact|message|send|write\s+to|reach\s+out\s+to)\b/i;

const BARE_STOP =
  /^(?:please\s+)?stop\b[\s,!.']*(?:(?:thanks|thank\s+you|please)(?:[\s,!.'–—-]+[a-z]{1,20})?)?[\s,!.']*$/i;

const STOP_EMAILING =
  /\bstop\s+(?:emailing|sending|contacting|messaging|these\s+emails|the\s+emails|your\s+emails)\b/i;

/** A request that ends with "stop", e.g. "Thanks, but please stop." */
const STOPS_AT_END =
  /(?:^|[\s,;:–—-])(?:please\s+)?stop[.!\s]*$/i;

/**
 * The start of a quoted original. Covers the common Gmail ("On Thu, Nov 19,
 * 2026 at 3:33 AM … wrote:"), Apple Mail ("On Thursday, November 19, 2026 …
 * wrote:"), day-first ("On 19 Nov 2026 … wrote:"), and Outlook
 * ("-----Original Message-----" / "From:") shapes, including at position 0.
 */
const QUOTE_START =
  /(?:^|\s)(?:On\s+(?:(?:[A-Z][a-z]+),?\s+)?(?:(?:[A-Z][a-z]+\s+\d{1,2},\s+\d{4})|(?:\d{1,2}\s+[A-Z][a-z]+\s+\d{4}))[\s\S]*?\bwrote:|-----Original Message-----)|(?:^|\n)[ \t]*From:\s/i;

/** A bottom-posted bare "stop" on its own line after the quoted original. */
const BARE_STOP_LINE =
  /(?:^|\n)[ \t]*(?:please\s+)?stop\b[\s,!.']*(?:thanks|thank\s+you|please)?[\s,!.']*$/im;

/**
 * A bottom-posted opt-out after the quote. Deliberately narrower than
 * UNSUBSCRIBE_TEXT: a quoted sequence footer ("Click here to unsubscribe")
 * must not suppress a benign reply, but "please unsubscribe me" or
 * "don't email me" in the tail is the person's own text.
 */
const TAIL_OPTOUT =
  /\b(?:please\s+)?unsubscribe\s+me\b|\bplease\s+unsubscribe\b|\b(?:don'?t|do\s+not|never)\s+(?:email|contact|message|send)\b|\bopt\s+me\s+out\b/i;

function matchesOptOut(text: string): boolean {
  return (
    UNSUBSCRIBE_TEXT.test(text) ||
    DO_NOT_CONTACT.test(text) ||
    BARE_STOP.test(text) ||
    STOP_EMAILING.test(text) ||
    BARE_STOP_LINE.test(text) ||
    STOPS_AT_END.test(text)
  );
}

/** True when the text asks to stop receiving email. Never throws on empty input. */
export function isUnsubscribeText(text: string): boolean {
  if (typeof text !== "string") return false;
  // Normalize the smart apostrophes iOS/macOS clients emit before matching.
  const value = text.replace(/[‘’´]/g, "'").trim();
  if (value === "") return false;

  const quote = value.match(QUOTE_START);
  if (quote === null) return matchesOptOut(value);

  const index = quote.index ?? 0;
  const ownText = value.slice(0, index).trim();
  const tail = value.slice(index + quote[0].length).trim();

  // Check the reply's own text above the quote, plus a bottom-posted bare
  // "stop"/opt-out after it. Never scan the quoted body for the generic
  // "unsubscribe" word: a quoted footer must not suppress a benign reply.
  return (
    matchesOptOut(ownText) ||
    (tail !== "" && (BARE_STOP_LINE.test(tail) || TAIL_OPTOUT.test(tail)))
  );
}
