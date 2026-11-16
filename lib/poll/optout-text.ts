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

/** True when the text asks to stop receiving email. Never throws on empty input. */
export function isUnsubscribeText(text: string): boolean {
  if (typeof text !== "string") return false;
  const value = text.trim();
  if (value === "") return false;
  return (
    UNSUBSCRIBE_TEXT.test(value) ||
    BARE_STOP.test(value) ||
    STOP_EMAILING.test(value)
  );
}
