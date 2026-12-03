/**
 * Removes the quoted copy of earlier messages that mail clients append to a
 * reply, so the Inbox shows only what the sender wrote.
 *
 * The cut happens at the element that starts the quote: Gmail's
 * `gmail_quote`/`gmail_attr` wrapper, Yahoo's `yahoo_quoted`, Outlook's
 * `divRplyFwdMsg`/`appendonsend` container or `From:`-headed divider, Apple
 * Mail's `blockquote type="cite"`, and the generic "On <date> … wrote:"
 * attribution. Everything after that point belongs to the quoted message, so
 * one cut is enough. A body that is nothing but a quote (a bottom-posted reply,
 * or a message with no quote at all) is returned unchanged rather than emptied.
 */

/** Patterns that begin the quoted original in an HTML body, in any order. */
const HTML_QUOTE_MARKERS: readonly RegExp[] = [
  // Gmail's reply wrapper and the attribution line directly above it.
  /<[a-z][^>]*\bclass\s*=\s*["'][^"']*\bgmail_(?:quote|attr)\b/i,
  // Yahoo Mail's wrapper.
  /<[a-z][^>]*\bid\s*=\s*["'][^"']*\byahoo_quoted/i,
  // Outlook web/desktop/mobile reply containers (some carry an `x_` prefix).
  /<[a-z][^>]*\bid\s*=\s*["'][^"']*(?:divRplyFwdMsg|appendonsend|mail-editor-reference-message-container)/i,
  // Outlook's horizontal rule and the "From:" header that follows it.
  /<hr\b[^>]*>[\s\S]{0,400}?\bFrom:\s/i,
  // Outlook's top-border divider when it omits the rule.
  /<div\b[^>]*\bborder-top\b[^>]*>[\s\S]{0,200}?\bFrom:\s/i,
  // `type="cite"` quotes, Apple Mail among them.
  /<blockquote\b[^>]*\btype\s*=\s*["']cite["']/i,
  // Outlook's plain header block.
  /-{2,}\s*Original Message\s*-{2,}/i,
  // "On <date> … wrote:" above a quote that has no wrapper of its own. The
  // date keeps ordinary prose such as "On Monday we wrote: …" from matching.
  /(?:^|>)\s*On\s+(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*,?\s+)?(?:(?:[A-Z][a-z]+\s+\d{1,2},?\s+\d{4})|(?:\d{1,2}\s+[A-Z][a-z]+\s+\d{4})|\d{1,2}\/\d{1,2}\/\d{2,4})[\s\S]{0,350}?wrote:\s*(?:<|$)/,
];

/** Patterns that begin the quoted original in a plain-text body, line-anchored. */
const TEXT_QUOTE_MARKERS: readonly RegExp[] = [
  // A `>`-quoted block.
  /(?:^|\n)[ \t]*>/,
  // Outlook's divider and header block.
  /(?:^|\n)[ \t]*-{2,}\s*Original Message\s*-{2,}/i,
  /(?:^|\n)[ \t]*_{8,}[ \t]*(?=\n|$)/,
  /(?:^|\n)[ \t]*From:\s.+\n(?:[ \t]*(?:Sent|Date|To|Subject|Cc):\s)/i,
  // "On <date> … wrote:" on its own line. As in the HTML pattern, the date
  // keeps ordinary prose such as "On the call, she wrote:" from matching.
  /(?:^|\n)[ \t]*On\s+(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*,?\s+)?(?:(?:[A-Z][a-z]+\s+\d{1,2},?\s+\d{4})|(?:\d{1,2}\s+[A-Z][a-z]+\s+\d{4})|\d{1,2}\/\d{1,2}\/\d{2,4})[\s\S]{0,350}?wrote:[ \t]*(?=\n|$)/i,
];

/** The index where the first quote marker starts, or null when there is none. */
function findQuoteStart(
  value: string,
  markers: readonly RegExp[],
  /** Cut after a leading `>`: it closes the reply's own last tag in HTML. */
  skipLeadingClose: boolean,
): number | null {
  let cut: number | null = null;
  for (const marker of markers) {
    const match = marker.exec(value);
    if (match === null) continue;

    // A marker that consumes the preceding newline (or, in HTML, the closing
    // `>` of the reply's own last tag) starts the cut after that character, so
    // the reply's own text and markup stay intact.
    let start = match.index;
    if (match[0].startsWith("\n") || (skipLeadingClose && match[0].startsWith(">"))) {
      start += 1;
    }

    if (cut === null || start < cut) cut = start;
  }
  return cut;
}

/** True when the markup still shows text, an image, or a rule. */
function hasVisibleContent(html: string): boolean {
  const text = html
    .replace(/<(?:script|style)\b[^>]*>[\s\S]*?<\/(?:script|style)\s*>/gi, "")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;|&#160;/gi, " ")
    .trim();
  return text !== "" || /<(?:img|hr)\b/i.test(html);
}

/** Drops the blank line breaks a mail client leaves where the quote started. */
function trimTrailingBreaks(html: string): string {
  return html
    // The attribution usually sits in the reply client's own wrapper element;
    // cutting after its `>` leaves that opener dangling at the end.
    .replace(/<(?:div|p|span)\b[^>]*>\s*$/i, "")
    .replace(/(?:\s*<br\s*\/?>)+(?:\s*)$/i, "")
    .replace(/\s+$/, "");
}

/**
 * Strips the quoted original from a reply's HTML body. The reply's own markup
 * may end unclosed where the quote began; the emailed document renders it in a
 * browser, which closes it.
 */
export function stripQuotedReplyHtml(html: string): string {
  if (typeof html !== "string" || html.trim() === "") return html;

  const cut = findQuoteStart(html, HTML_QUOTE_MARKERS, true);
  if (cut === null || cut === 0) return html;

  const stripped = trimTrailingBreaks(html.slice(0, cut));
  return hasVisibleContent(stripped) ? stripped : html;
}

/**
 * Strips the quoted original from a reply's plain-text body, keeping the
 * reply's own lines above the quote.
 */
export function stripQuotedReplyText(text: string): string {
  if (typeof text !== "string" || text.trim() === "") return text;

  const cut = findQuoteStart(text, TEXT_QUOTE_MARKERS, false);
  if (cut === null || cut === 0) return text;

  const stripped = text.slice(0, cut).replace(/\s+$/, "");
  return stripped.trim() === "" ? text : stripped;
}
