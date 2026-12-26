/**
 * Plain-text alternative for an HTML email body.
 *
 * TipTap HTML carries structure that a flattening text helper loses. The
 * plain-text MIME part should keep paragraph and list breaks, show link targets,
 * and reference images, so a text-only client still sees the message's shape.
 * Client-safe: no server-only imports.
 */

const IMAGE = /<img\b[^>]*\bsrc\s*=\s*"([^"]*)"[^>]*>/gi;
const LINK = /<a\b[^>]*\bhref\s*=\s*"([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi;
const LIST_ITEM = /<li\b[^>]*>/gi;
const PARAGRAPH_END = /<\/(?:p|div|h[1-6]|blockquote)>/gi;
const LIST_END = /<\/(?:ul|ol)>/gi;
const LINE_END = /<\/(?:tr|td|th)>|<br\s*\/?>|<hr\s*\/?>/gi;
const TAG = /<[^>]*>/g;

export function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    // Numeric entities decode after the named ones so `&#38;lt;` becomes the
    // literal `&lt;` rather than being decoded twice.
    .replace(/&#x([0-9a-f]+);/gi, (match, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : match;
    })
    .replace(/&#(\d+);/g, (match, digits: string) => {
      const code = Number.parseInt(digits, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : match;
    })
    // Decode ampersands last so an escaped entity (`&amp;lt;`) stays literal
    // text instead of being decoded twice.
    .replace(/&amp;/gi, "&");
}

/** Visible text of an HTML body, keeping block breaks, link URLs, and images. */
export function emailHtmlToText(html: string): string {
  if (typeof html !== "string") return "";

  // Links become `label (url)` unless the label already is the URL. Keep the
  // raw entities here; the single final decode below handles them once.
  const withLinks = html.replace(LINK, (match, href: string, label: string) => {
    const text = label.replace(TAG, "").trim();
    const url = href.trim();
    const decodedText = decodeEntities(text);
    const decodedUrl = decodeEntities(url);
    if (decodedUrl === "") return text;
    if (decodedText === "" || decodedText === decodedUrl) return url;
    return `${text} (${url})`;
  });

  // An image has no text; reference its URL so the plain-text part is useful.
  const withImages = withLinks.replace(IMAGE, (match, src: string) => {
    const url = src.trim();
    return url === "" ? "" : `\n[Image: ${url}]\n`;
  });

  return decodeEntities(
    withImages
      .replace(LIST_ITEM, "\n• ")
      .replace(PARAGRAPH_END, "\n\n")
      .replace(LIST_END, "\n")
      .replace(LINE_END, "\n")
      .replace(TAG, ""),
  )
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
