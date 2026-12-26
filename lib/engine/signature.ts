/**
 * Per-mailbox signature handling for outgoing email.
 * Client-safe: no server-only imports.
 *
 * A signature is the HTML authored in Settings > Mailboxes and is appended to
 * every email sent from that mailbox. It is trusted authored HTML, exactly like
 * a template body; only attribute values are ever escaped.
 */

import { emailHtmlToText } from "@/lib/email/text";
import { hasTemplateBodyContent } from "@/lib/templates/body";

/** True when a stored signature would add something to an email. */
export function hasSignatureContent(
  signatureHtml: string | null | undefined,
): signatureHtml is string {
  return typeof signatureHtml === "string" && hasTemplateBodyContent(signatureHtml);
}

/**
 * Appends a signature the way Gmail web does: a blank line, then the signature
 * in its `gmail_signature` block (no "-- " line). Returns the body unchanged
 * when there is no signature to add.
 */
export function appendSignatureHtml(
  bodyHtml: string,
  signatureHtml: string | null | undefined,
): string {
  if (!hasSignatureContent(signatureHtml)) return bodyHtml;
  return `${bodyHtml}<div><br></div><div dir="ltr" class="gmail_signature" data-smartmail="gmail_signature">${signatureHtml}</div>`;
}

/**
 * Plain-text form of a signature, or null when there is nothing to append.
 * It keeps line breaks and link targets like the message body does.
 */
export function signatureText(
  signatureHtml: string | null | undefined,
): string | null {
  if (!hasSignatureContent(signatureHtml)) return null;
  const text = emailHtmlToText(signatureHtml);
  return text === "" ? null : text;
}
