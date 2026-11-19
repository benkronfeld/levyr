/**
 * Builds the sandboxed document used by the wizard's Preview stage. Pure and
 * client-safe: the caller supplies the app's resolved font stack and the
 * `@font-face` rules collected from the page, because a sandboxed iframe
 * cannot inherit the parent document's styles.
 */

export interface PreviewDocumentFonts {
  /** CSS `font-family` value resolved from the app document. */
  fontFamily?: string;
  /** Serialized `@font-face` rules for the app's webfont. */
  fontFaces?: string;
}

/** Sans-serif stack used before the resolved font is read on the client. */
export const FALLBACK_FONT_FAMILY =
  'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Arial, sans-serif';

/**
 * Mirrors the email composer's content styles so a preview reads like the
 * content box: 14px sans-serif body text, compact block spacing, brand links.
 */
const CONTENT_STYLES = [
  "html{background:#fff}",
  "body{margin:0;padding:16px;font-size:14px;line-height:1.5;color:#000}",
  "p{margin:8px 0}p:first-child{margin-top:0}p:last-child{margin-bottom:0}",
  "h1{font-size:20px;font-weight:600;margin:16px 0 8px}",
  "h2{font-size:18px;font-weight:600;margin:16px 0 8px}",
  "h3{font-size:16px;font-weight:600;margin:12px 0 8px}",
  "ul,ol{margin:8px 0;padding-left:24px}",
  "ul{list-style:disc}ol{list-style:decimal}",
  "blockquote{margin:8px 0;padding-left:12px;border-left:2px solid #d1d5db;color:#4b5563}",
  "a{color:#229dc8;text-decoration:underline}",
  "img{max-width:100%;margin:8px 0;border-radius:4px}",
  "hr{border:0;border-top:1px solid #e5e5e5;margin:16px 0}",
  "code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;background:#f3f4f6;border-radius:4px;padding:2px 4px;font-size:12px}",
].join("");

/** Wraps rendered email HTML in a complete document using the app's font. */
export function buildPreviewDocument(
  html: string,
  fonts: PreviewDocumentFonts = {},
): string {
  const family = fonts.fontFamily?.trim() ?? "";
  const fontFamily = family === "" ? FALLBACK_FONT_FAMILY : family;
  const fontFaces = fonts.fontFaces?.trim() ?? "";

  return [
    "<!doctype html>",
    '<html><head><meta charset="utf-8" />',
    fontFaces === "" ? "" : `<style>${fontFaces}</style>`,
    `<style>body{font-family:${fontFamily}}${CONTENT_STYLES}</style>`,
    "</head><body>",
    html,
    "</body></html>",
  ].join("");
}
