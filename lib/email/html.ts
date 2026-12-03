/**
 * Email-safe HTML for the outgoing message body.
 *
 * The composer stores authored TipTap fragments (`<p>`, lists, headings,
 * links). Sent bare, every mail client applies its own defaults: a `<p>` gets
 * the browser's small margins instead of the full blank line a Gmail-composed
 * email carries, and font and line height are left to the client. The message
 * therefore reads slightly cramped, unevenly spaced, and different from a
 * normal email. This module adds an explicit font and block rhythm so the sent
 * message looks the same everywhere.
 *
 * Inline styles, not a `<style>` block: mail clients that ignore embedded
 * stylesheets (and the app's own preview frame, which strips them) still get
 * the spacing. Existing inline styles win, so the opt-out footer keeps its own
 * margin.
 *
 * Keep this out of `renderEmail`: the wizard preview loads that HTML into the
 * composer and compares the user's draft against it, so it must stay the bare
 * fragment the editor saved.
 *
 * Client-safe: no server-only imports.
 */

/** Block-level spacing, keyed by lowercased tag name. */
const BLOCK_STYLES: Readonly<Record<string, string>> = {
  // One full line box between paragraphs, matching a Gmail-composed message.
  p: "margin:0 0 1.4em",
  ul: "margin:0 0 1.4em;padding-left:24px",
  ol: "margin:0 0 1.4em;padding-left:24px",
  li: "margin:0 0 .35em",
  h1: "font-size:20px;line-height:1.3;margin:0 0 .6em",
  h2: "font-size:17px;line-height:1.3;margin:0 0 .6em",
  h3: "font-size:15px;line-height:1.3;margin:0 0 .6em",
  blockquote:
    "margin:0 0 1.4em;padding-left:12px;border-left:2px solid #dddddd;color:#555555",
  hr: "border:0;border-top:1px solid #dddddd;margin:1.4em 0",
  img: "max-width:100%;height:auto",
};

const BLOCK_TAG =
  /<(p|ul|ol|li|h1|h2|h3|blockquote|hr|img)(\s[^>]*?)?\s*\/?>/gi;

const STYLE_ATTRIBUTE = /\sstyle\s*=\s*("([^"]*)"|'([^']*)')/i;

const EMAIL_BODY_STYLE = [
  "font-family:Arial,Helvetica,sans-serif",
  "font-size:14px",
  "line-height:1.4",
  "color:#222222",
].join(";");

/**
 * Merges one block style into a start tag. An existing inline style is kept
 * after ours, so a declaration the author (or the opt-out footer) set wins.
 */
function styleStartTag(
  tag: string,
  attributes: string | undefined,
  style: string,
): string {
  const attrs = (attributes ?? "").replace(/\s*\/$/, "");
  const existing = STYLE_ATTRIBUTE.exec(attrs);

  if (existing !== null) {
    const quote = existing[1].startsWith('"') ? '"' : "'";
    const value = existing[2] ?? existing[3] ?? "";
    const merged = ` style=${quote}${style};${value}${quote}`;
    return `<${tag}${attrs.replace(STYLE_ATTRIBUTE, merged)}>`;
  }

  return `<${tag}${attrs} style="${style}">`;
}

/**
 * Wraps an authored body fragment in the document styling every outgoing email
 * uses. Trusted HTML: the fragment's content is interpolated untouched.
 */
export function formatEmailHtml(bodyHtml: string): string {
  const styled = bodyHtml.replace(
    BLOCK_TAG,
    (_, tag: string, attributes: string | undefined) => {
      const style = BLOCK_STYLES[tag.toLowerCase()];
      return style === undefined
        ? `<${tag}${attributes ?? ""}>`
        : styleStartTag(tag, attributes, style);
    },
  );

  return `<div style="${EMAIL_BODY_STYLE}">${styled}</div>`;
}
