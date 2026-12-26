/**
 * The HTML and plain-text parts of an outgoing email, shaped like a message
 * written in Gmail web: `<div dir="ltr">`, one `<div>` per line, no font or
 * spacing styles of our own.
 *
 * Keep this out of `renderEmail`'s HTML: the wizard preview loads that into the
 * composer and compares the user's draft against it, so it stays a bare
 * fragment.
 *
 * Client-safe: no server-only imports.
 */

import { isPixel, nodesToPlainText, toGmailNodes } from "@/lib/email/gmail";
import { serializeHtml } from "@/lib/email/tree";

/** A reply's quoted block, from `buildQuote`. */
export interface Quote {
  html: string;
  text: string;
}

/** Wraps an authored body (and signature) the way Gmail web sends it. */
export function formatEmailHtml(bodyHtml: string, quote: Quote | null = null): string {
  const nodes = toGmailNodes(bodyHtml);
  const message = serializeHtml(nodes.filter((node) => !isPixel(node)));
  // The tracking image stays last, outside the message and the quote.
  const pixel = serializeHtml(nodes.filter(isPixel));
  return `<div dir="ltr">${message}</div>${quote?.html ?? ""}${pixel}`;
}

/** Gmail's plain-text alternative for the same body. */
export function formatEmailText(bodyHtml: string, quote: Quote | null = null): string {
  const text = nodesToPlainText(toGmailNodes(bodyHtml));
  return quote === null ? text : `${text}\n\n${quote.text}`;
}
