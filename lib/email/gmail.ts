/**
 * Turns authored bodies into the markup, plain text, and quoted-reply block the
 * Gmail web composer emits. See
 * `Core Documentation/docs/reference/gmail-format.md` for what each rule is
 * based on. Client-safe: no server-only imports.
 *
 * Two authoring shapes reach this module:
 *   - `<div>` per line, what the composer writes now. Sent line for line.
 *   - `<p>` per paragraph, from templates saved before the composer changed.
 *     Those were sent with a blank line between paragraphs, so one is written.
 */

import { decodeEntities } from "@/lib/email/text";
import { parseHtml, serializeHtml, type ElementNode, type HtmlNode } from "@/lib/email/tree";

export const GMAIL_QUOTE_STYLE =
  "margin:0px 0px 0px 0.8ex;border-left:1px solid rgb(204,204,204);padding-left:1ex";
const LIST_ITEM_STYLE = "margin-left:15px";
const SIGNATURE_CLASS = "gmail_signature";
export const PLAIN_WRAP_WIDTH = 76;

/** `body` drops authored styling; `signature` keeps it, as Gmail's settings do. */
export type BodyMode = "body" | "signature";

const UNWRAPPED = new Set(["span", "font", "section", "article", "header", "footer", "main", "nav", "code", "mark", "small", "big", "center", "html", "head", "body", "label", "figure"]);
const RENAMED: Readonly<Record<string, string>> = { strong: "b", em: "i", s: "strike", del: "strike" };
const KEPT_ATTRIBUTES: Readonly<Record<string, readonly string[]>> = {
  a: ["href"],
  img: ["src", "alt", "width", "height"],
  ol: ["start", "type"],
  td: ["colspan", "rowspan"],
  th: ["colspan", "rowspan"],
};
const HEADING_SIZE: Readonly<Record<string, string>> = { h1: "6", h2: "4" };
/** Blocks that legacy paragraph spacing separated with a blank line. */
const SPACED = new Set(["p", "ul", "ol", "blockquote", "h1", "h2", "h3", "h4", "h5", "h6"]);
const BLOCKS = new Set(["div", "p", "ul", "ol", "li", "blockquote", "table", "thead", "tbody", "tr", "h1", "h2", "h3", "h4", "h5", "h6", "pre", "hr"]);

function element(tag: string, children: HtmlNode[] = [], attrs: Record<string, string> = {}): ElementNode {
  return { tag, attrs, children };
}

export function isSignature(node: HtmlNode): boolean {
  return typeof node !== "string" && (node.attrs.class ?? "").split(/\s+/).includes(SIGNATURE_CLASS);
}

/** The open-tracking image. It is carried through untouched. */
export function isPixel(node: HtmlNode): boolean {
  return typeof node !== "string" && node.tag === "img" && node.attrs.width === "1" && node.attrs.height === "1";
}

function isBlankText(text: string): boolean {
  return decodeEntities(text).replace(/[\s\u00a0]+/g, "") === "";
}

function hasContent(node: HtmlNode): boolean {
  if (typeof node === "string") return !isBlankText(node);
  if (node.tag === "img" || node.tag === "hr" || node.tag === "table") return true;
  return node.children.some(hasContent);
}

/** Source indentation between block tags is not content. */
function isFormattingSpace(nodes: readonly HtmlNode[], index: number): boolean {
  const node = nodes[index];
  if (typeof node !== "string" || node.trim() !== "") return false;
  const block = (other: HtmlNode | undefined) =>
    other === undefined || (typeof other !== "string" && BLOCKS.has(other.tag));
  return block(nodes[index - 1]) || block(nodes[index + 1]);
}

function textRun(text: string): string {
  return text
    .replace(/\r?\n|\t/g, " ")
    // Gmail keeps typed runs of spaces with non-breaking spaces.
    .replace(/ {2,}/g, (run) => `${"&nbsp;".repeat(run.length - 1)} `);
}

function cleanAttributes(node: ElementNode, mode: BodyMode): Record<string, string> {
  if (mode === "signature") {
    return Object.fromEntries(
      Object.entries(node.attrs).filter(
        ([name]) => name !== "id" && name !== "class" && !name.startsWith("data-") && !name.startsWith("on"),
      ),
    );
  }
  const kept = KEPT_ATTRIBUTES[node.tag] ?? [];
  return Object.fromEntries(Object.entries(node.attrs).filter(([name]) => kept.includes(name)));
}

function listItemChildren(nodes: HtmlNode[], mode: BodyMode): HtmlNode[] {
  const out: HtmlNode[] = [];
  let previousWasLine = false;
  for (const node of nodes) {
    if (typeof node !== "string" && (node.tag === "p" || node.tag === "div")) {
      if (previousWasLine) out.push(element("br"));
      out.push(...convert(node.children, mode));
      previousWasLine = true;
    } else if (typeof node === "string" && node.trim() === "") {
      continue;
    } else {
      out.push(...convert([node], mode));
      previousWasLine = false;
    }
  }
  return out;
}

function line(node: ElementNode, mode: BodyMode): ElementNode {
  const attrs = mode === "signature" ? cleanAttributes(node, mode) : {};
  if (!hasContent(node)) return element("div", [element("br")], attrs);
  return element("div", convert(node.children, mode), attrs);
}

function convertElement(node: ElementNode, mode: BodyMode): HtmlNode[] {
  if (isPixel(node)) return [node];
  if (isSignature(node)) {
    return [
      element("div", convert(node.children, "signature"), {
        dir: "ltr",
        class: SIGNATURE_CLASS,
        "data-smartmail": SIGNATURE_CLASS,
      }),
    ];
  }

  const { tag } = node;
  if (tag === "p" || tag === "div") return [line(node, mode)];
  if (mode === "body" && UNWRAPPED.has(tag)) return convert(node.children, mode);
  if (/^h[1-6]$/.test(tag)) {
    const bold = element("b", convert(node.children, mode));
    const size = HEADING_SIZE[tag];
    return [element("div", [size === undefined ? bold : element("font", [bold], { size })])];
  }
  if (tag === "pre") {
    return node.children
      .map((child) => (typeof child === "string" ? child : serializeHtml(child.children)))
      .join("")
      .split("\n")
      .map((text) => element("div", text === "" ? [element("br")] : [textRun(text)]));
  }
  if (tag === "ul" || tag === "ol") {
    return [element(tag, convert(node.children, mode), cleanAttributes(node, mode))];
  }
  if (tag === "li") {
    return [element("li", listItemChildren(node.children, mode), { style: LIST_ITEM_STYLE })];
  }
  if (tag === "blockquote") {
    return [element("blockquote", convert(node.children, mode), { class: "gmail_quote", style: GMAIL_QUOTE_STYLE })];
  }

  const renamed = RENAMED[tag] ?? tag;
  return [element(renamed, convert(node.children, mode), cleanAttributes(node, mode))];
}

function convert(nodes: readonly HtmlNode[], mode: BodyMode): HtmlNode[] {
  const out: HtmlNode[] = [];
  // The last real block, so legacy paragraph spacing can be decided.
  let previous: { tag: string; content: boolean } | null = null;

  nodes.forEach((node, index) => {
    if (typeof node === "string") {
      if (isFormattingSpace(nodes, index)) return;
      out.push(textRun(node));
      previous = null;
      return;
    }

    const content = hasContent(node);
    if (
      mode === "body" &&
      previous !== null &&
      previous.content &&
      content &&
      SPACED.has(previous.tag) &&
      SPACED.has(node.tag) &&
      (previous.tag === "p" || node.tag === "p")
    ) {
      out.push(element("div", [element("br")]));
    }
    out.push(...convertElement(node, mode));
    if (!isPixel(node)) previous = { tag: node.tag, content };
  });

  return out;
}

/** The body as Gmail writes it: one `<div>` per line, no styling of our own. */
export function toGmailNodes(html: string, mode: BodyMode = "body"): HtmlNode[] {
  return convert(parseHtml(html), mode);
}

/**
 * The same lines, shaped for the editor: an empty line is `<div></div>`, since
 * the editor would read `<div><br></div>` as two lines.
 */
export function toEditorHtml(html: string, mode: BodyMode = "body"): string {
  return serializeHtml(toGmailNodes(html, mode))
    .replace(/<div><br><\/div>/g, "<div></div>")
    .replace(/ style="margin-left:15px"/g, "");
}

/**
 * What the composer saves. An empty `<div>` has no height wherever the body is
 * shown or sent as it is, so a blank line is written the way Gmail writes it.
 */
export function fromEditorHtml(html: string): string {
  return html.replace(/<div><\/div>/g, "<div><br></div>");
}

// ---------------------------------------------------------------- plain text

/** Wraps one line at spaces, the way Gmail's plain-text part is wrapped. */
function wrapLine(text: string): string[] {
  const lines: string[] = [];
  let rest = text;
  while (rest.length > PLAIN_WRAP_WIDTH) {
    let cut = rest.lastIndexOf(" ", PLAIN_WRAP_WIDTH);
    // A word longer than the width (usually a URL) stays whole.
    if (cut <= 0) cut = rest.indexOf(" ", PLAIN_WRAP_WIDTH);
    if (cut === -1) break;
    lines.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut + 1);
  }
  lines.push(rest);
  return lines;
}

export function quoteLines(text: string): string {
  return text
    .split("\n")
    .map((value) => (value === "" ? ">" : value.startsWith(">") ? `>${value}` : `> ${value}`))
    .join("\n");
}

/** Gmail's plain-text alternative for a body already in Gmail markup. */
export function nodesToPlainText(nodes: readonly HtmlNode[]): string {
  const lines: string[] = [];
  let current = "";
  const flush = () => {
    lines.push(...wrapLine(current.trimEnd()));
    current = "";
  };
  const flushIfOpen = () => {
    if (current !== "") flush();
  };
  const inline = (children: readonly HtmlNode[]): string => {
    const saved = current;
    const start = lines.length;
    current = "";
    children.forEach((child) => walk(child, null));
    const value = [...lines.splice(start), current].join("\n");
    current = saved;
    return value;
  };

  function walk(node: HtmlNode, marker: string | null): void {
    if (typeof node === "string") {
      current += decodeEntities(node.replace(/[\r\n\t]+/g, " ")).replace(/\u00a0/g, " ");
      return;
    }
    if (isPixel(node)) return;

    const { tag } = node;
    if (tag === "br") return flush();
    if (tag === "img") {
      const name = node.attrs.alt || decodeEntities(node.attrs.src ?? "").split(/[/?#]/).filter(Boolean).pop() || "image";
      current += `[image: ${name}]`;
      return;
    }
    if (tag === "hr") {
      flushIfOpen();
      lines.push("----------");
      return;
    }
    if (tag === "b" || tag === "i") {
      const value = inline(node.children);
      current += value.trim() === "" ? value : `*${value}*`;
      return;
    }
    if (tag === "a") {
      const label = inline(node.children);
      const href = decodeEntities(node.attrs.href ?? "");
      const bare = href.replace(/^mailto:/i, "");
      const same = label === href || label === bare || `${label}/` === href;
      current += href === "" || same ? label : label === "" ? `<${href}>` : `${label} <${href}>`;
      return;
    }
    if (tag === "ul" || tag === "ol") {
      flushIfOpen();
      let number = Number(node.attrs.start ?? 1);
      for (const child of node.children) {
        if (typeof child === "string") continue;
        walk(child, tag === "ul" ? "   - " : `   ${number++}. `);
      }
      return;
    }
    if (tag === "blockquote") {
      flushIfOpen();
      const start = lines.length;
      node.children.forEach((child) => walk(child, null));
      flushIfOpen();
      lines.push(...quoteLines(lines.splice(start).join("\n")).split("\n"));
      return;
    }

    const block = BLOCKS.has(tag);
    if (block) flushIfOpen();
    if (marker !== null) current += marker;
    node.children.forEach((child) => walk(child, null));
    if (block) flushIfOpen();
  }

  nodes.forEach((node) => walk(node, null));
  flushIfOpen();

  return lines.join("\n").replace(/^\n+|\n+$/g, "");
}

// ------------------------------------------------------------- quoted reply

export interface QuotedMessage {
  fromName: string | null;
  fromEmail: string;
  /** When the quoted message was sent. */
  date: Date;
  /** The sender's time zone; the attribution is written in it. */
  timeZone: string;
  html: string | null;
  text: string | null;
}

/** `Tue, Dec 22, 2026 at 3:04 PM`, as US English Gmail writes it. */
export function attributionDate(date: Date, timeZone: string): string {
  const format = (zone: string) =>
    new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).formatToParts(date);
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = format(timeZone);
  } catch {
    parts = format("UTC");
  }
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((entry) => entry.type === type)?.value ?? "";
  // Gmail puts a narrow no-break space before AM/PM.
  return `${part("weekday")}, ${part("month")} ${part("day")}, ${part("year")} at ${part("hour")}:${part("minute")}\u202f${part("dayPeriod")}`;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** The quoted original without its document shell, scripts, or tracking image. */
function quotableNodes(nodes: readonly HtmlNode[]): HtmlNode[] {
  return nodes.flatMap((node): HtmlNode[] => {
    if (typeof node === "string") return [node];
    if (isPixel(node) || node.tag === "meta" || node.tag === "head") return [];
    if (node.tag === "html" || node.tag === "body") return quotableNodes(node.children);
    return [{ ...node, children: quotableNodes(node.children) }];
  });
}

/** The `gmail_quote` block and its `>`-quoted plain text for a reply. */
export function buildQuote(message: QuotedMessage): { html: string; text: string } {
  const when = attributionDate(message.date, message.timeZone);
  const email = escapeHtml(message.fromEmail);
  const name = message.fromName?.trim() ? message.fromName.trim() : message.fromEmail;

  const original =
    message.html !== null && message.html.trim() !== ""
      ? quotableNodes(parseHtml(message.html))
      : parseHtml(
          `<div dir="ltr">${escapeHtml(message.text ?? "").replace(/\r?\n/g, "<br>")}</div>`,
        );
  const originalText =
    message.text !== null && message.text.trim() !== ""
      ? message.text.replace(/\r\n?/g, "\n").replace(/\n+$/, "")
      : nodesToPlainText(original);

  const html =
    '<br><div class="gmail_quote gmail_quote_container">' +
    `<div dir="ltr" class="gmail_attr">On ${when} ${escapeHtml(name)} ` +
    `&lt;<a href="mailto:${email}">${email}</a>&gt; wrote:<br></div>` +
    `<blockquote class="gmail_quote" style="${GMAIL_QUOTE_STYLE}">${serializeHtml(original)}</blockquote></div>`;
  const text = `On ${when} ${name} <${message.fromEmail}> wrote:\n\n${quoteLines(originalText)}`;

  return { html, text };
}
