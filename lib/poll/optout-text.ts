/**
 * Pure opt-out keyword matcher shared by message classification and the poll.
 *
 * A bare "stop"/"please stop" or an explicit instruction to stop emailing is an
 * opt-out. Ordinary prose that merely contains the word "stop" ("stop by the
 * office", "I had to stop using the other vendor") or that mentions a third
 * party ("do not contact my colleague") is not, so a legitimate reply is never
 * misclassified as an unsubscribe and over-suppressed.
 *
 * Mail clients append the quoted original to a reply, and Gmail flattens it
 * into the history snippet ("stop On Thu, Nov 19, 2026 … wrote: …"). The quote
 * is split off before matching so a bare "stop" survives, while a quoted footer
 * containing "unsubscribe" does not over-suppress a benign reply. The split
 * fires on the attribution date even when the snippet is truncated before
 * "wrote:", and a bottom-posted "stop"/opt-out line after the quote is still
 * recognized.
 */

/** Generic opt-out words. Safe in the reply's own text, not in a quoted body. */
const UNSUBSCRIBE_TEXT =
  /unsubscribe|opt[ -]?out|opt\s+me\s+out|remove me|take me off/i;

/**
 * "Don't email me again", "never contact us", and a bare "do not email" (the
 * whole message). Requires a first-person target, "again", or end-of-text so
 * "do not contact my colleague" and "I never email on weekends" are not
 * treated as opt-outs.
 */
const DO_NOT_CONTACT =
  /\b(?:do\s+not|don'?t|dont|never)\s+(?:email|contact|message|send|write\s+to|reach\s+out\s+to)\b(?:\s+(?:me|us)\b|\s+again\b|[.!?\s]*$)/i;

/** "No more emails please." / "No more messages, thanks." at a sentence start. */
const NO_MORE_EMAILS =
  /(?:^|[.!?,]\s+|\n)\s*no\s+more\s+(?:emails?|messages?)\b/i;

/** "I don't want any more emails." */
const DONT_WANT_EMAILS =
  /\b(?:do\s+not|don'?t|dont)\s+want\s+(?:any\s+)?more\s+(?:emails?|messages?)\b/i;

const BARE_STOP =
  /^(?:please\s+)?stop\b[\s,!.']*(?:(?:thanks|thank\s+you|please)(?:[\s,!.'–—-]+[a-z]{1,20})?)?[\s,!.']*$/i;

/**
 * "Stop emailing", "stop sending these", "stop all emails", "stop the emails".
 * The email-object form must end the clause so "stop emails from going to spam"
 * is not an opt-out.
 */
const STOP_EMAILING =
  /\bstop\s+(?:emailing|sending|contacting|messaging)\b|\bstop\s+(?:all\s+(?:of\s+)?)?(?:the\s+|these\s+|your\s+)?emails?\b(?:[.!]|\s+(?:please|thanks|now)\b|\s*$)/i;

/**
 * A request that ends with "please stop" ("Thanks, but please stop."). The
 * "please" keeps benign "We should stop." / "Let's stop." out.
 */
const STOPS_AT_END = /(?:^|[\s,;:–—-])please\s+stop[.!\s]*$/i;

/** "I want to stop." (but not "I want to stop by the office"). */
const WANT_TO_STOP =
  /\bI\s+(?:want|need|would\s+like)\s+to\s+stop[.!\s]*$/i;

/**
 * A sentence that begins with "stop." / "please stop." — Gmail collapses the
 * newline, so "Please stop. I'm not interested." arrives on one line. Anchored
 * to a sentence boundary so "Let's stop." and "We should stop." do not match.
 */
const STOP_SENTENCE = /(?:^|[,.!?]\s+|\n)\s*(?:please\s+)?stop[.!](?:\s|$)/i;

/**
 * The start of a quoted original. Covers the common Gmail ("On Thu, Nov 19,
 * 2026 at 3:33 AM … wrote:"), Apple Mail ("On Thursday, November 19, 2026 …
 * wrote:"), day-first ("On 19 Nov 2026 … wrote:"), and Outlook
 * ("-----Original Message-----" / "From:") shapes, including at position 0.
 * `wrote:` is deliberately not required: a Gmail snippet truncates the
 * attribution, and splitting on the date still isolates the reply's own text.
 */
const QUOTE_START =
  /(?:^|\s)(?:On\s+(?:(?:[A-Z][a-z]+),?\s+)?(?:(?:[A-Z][a-z]+\s+\d{1,2},\s+\d{4})|(?:\d{1,2}\s+[A-Z][a-z]+\s+\d{4}))\b|-----Original Message-----)|(?:^|\n)[ \t]*From:\s/i;

/** A bottom-posted bare "stop" on its own line after the quoted original. */
const BARE_STOP_LINE =
  /(?:^|\n)[ \t]*(?:please\s+)?stop\b[\s,!.']*(?:thanks|thank\s+you|please)?[\s,!.']*$/im;

/** A bottom-posted opt-out sentence after the quote ("please unsubscribe me"). */
const TAIL_OPTOUT =
  /\bplease\s+unsubscribe\b|\bunsubscribe\s+me\b|\b(?:don'?t|do\s+not|never)\s+(?:email|contact|message|send)\s+(?:me|us)\b|\bopt\s+me\s+out\b/i;

/**
 * A bottom-posted opt-out that is the whole line ("Remove me", "Take me off",
 * "Unsubscribe"). Anchored to the line so a quoted `> remove me` in the history
 * does not suppress, and so "Click here to unsubscribe" does not either.
 */
const TAIL_LINE_OPTOUT =
  /(?:^|\n)[ \t]*(?:please\s+)?(?:unsubscribe(?:\s+me)?|remove\s+me|take\s+me\s+off|opt\s+me\s+out)[.!]*[ \t]*$/im;

/**
 * A bottom-posted opt-out sentence that starts its own line ("stop emailing
 * me"). Anchored so a quoted original such as "… wrote: stop emailing" cannot
 * suppress a benign reply.
 */
const TAIL_BARE_OPTOUT_LINE =
  /(?:^|\n)[ \t]*(?:please\s+)?(?:stop\s+(?:emailing|sending|contacting|messaging)\b|stop\s+(?:all\s+(?:of\s+)?)?(?:the\s+|these\s+|your\s+)?emails?\b|no\s+more\s+(?:emails?|messages?)\b|(?:i\s+)?(?:do\s+not|don'?t|dont)\s+want\s+(?:any\s+)?more\s+(?:emails?|messages?)\b|i\s+(?:want|need|would\s+like)\s+to\s+stop\b)[^\n]*$/im;

function matchesOptOut(text: string): boolean {
  return (
    UNSUBSCRIBE_TEXT.test(text) ||
    DO_NOT_CONTACT.test(text) ||
    NO_MORE_EMAILS.test(text) ||
    DONT_WANT_EMAILS.test(text) ||
    BARE_STOP.test(text) ||
    STOP_EMAILING.test(text) ||
    STOPS_AT_END.test(text) ||
    WANT_TO_STOP.test(text) ||
    STOP_SENTENCE.test(text) ||
    BARE_STOP_LINE.test(text)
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
    (tail !== "" &&
      (BARE_STOP_LINE.test(tail) ||
        TAIL_OPTOUT.test(tail) ||
        TAIL_LINE_OPTOUT.test(tail) ||
        // Restore the specific bottom-posted forms, anchored to their own
        // line so a quoted original cannot suppress a benign reply.
        // UNSUBSCRIBE_TEXT stays excluded for the same reason.
        TAIL_BARE_OPTOUT_LINE.test(tail)))
  );
}
