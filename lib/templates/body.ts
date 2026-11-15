/**
 * Helpers for the HTML email body stored on templates.
 * Client-safe: no server-only imports.
 */

const BLOCK_BOUNDARY = /<\/(?:p|div|li|ul|ol|h[1-6]|blockquote|tr|td|th)>|<br\s*\/?>|<hr\s*\/?>/gi;
const TAG = /<[^>]*>/g;
const IMAGE = /<img\b[^>]*>/i;

/** Visible text of an HTML body, with entities and whitespace normalized. */
export function templateBodyText(html: string): string {
  return html
    .replace(BLOCK_BOUNDARY, " ")
    .replace(TAG, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/** The body counts as written when it has visible text or an image. */
export function hasTemplateBodyContent(html: string): boolean {
  return templateBodyText(html) !== "" || IMAGE.test(html);
}
