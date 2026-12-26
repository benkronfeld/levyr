/**
 * A small, tolerant HTML tree for email bodies. There is no DOM on the server,
 * and the bodies are composer fragments, pasted signatures, or the HTML of a
 * message being quoted. Text stays exactly as written (entities included).
 * Client-safe: no server-only imports.
 */

export interface ElementNode {
  tag: string;
  attrs: Record<string, string>;
  children: HtmlNode[];
}

/** A string is a raw (still entity-encoded) text run. */
export type HtmlNode = string | ElementNode;

const TOKEN =
  /<!--[\s\S]*?-->|<![^>]*>|<\/?([a-zA-Z][a-zA-Z0-9:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/g;
const ATTRIBUTE = /([^\s"'=/<>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
const VOID = new Set(["br", "img", "hr", "input", "meta", "link", "wbr", "col", "area", "source", "base"]);
const DROPPED = new Set(["script", "style", "title"]);
/** Opening one of these ends an unclosed paragraph, as a browser would. */
const CLOSES_P = new Set(["p", "div", "ul", "ol", "table", "blockquote", "h1", "h2", "h3", "h4", "h5", "h6", "pre", "hr"]);

function parseAttributes(source: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const match of source.matchAll(ATTRIBUTE)) {
    attrs[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? "";
  }
  return attrs;
}

export function parseHtml(html: string): HtmlNode[] {
  const root: ElementNode = { tag: "#root", attrs: {}, children: [] };
  const stack: ElementNode[] = [root];
  const top = () => stack[stack.length - 1];
  let dropping: string | null = null;
  let last = 0;

  const addText = (text: string) => {
    if (text !== "" && dropping === null) top().children.push(text);
  };

  for (const match of html.matchAll(TOKEN)) {
    addText(html.slice(last, match.index));
    last = match.index + match[0].length;

    const tag = match[1]?.toLowerCase();
    if (tag === undefined) continue; // comment or doctype
    const closing = match[0].startsWith("</");

    if (dropping !== null) {
      if (closing && tag === dropping) dropping = null;
      continue;
    }

    if (closing) {
      // Close up to the nearest matching element; a stray end tag is ignored.
      for (let index = stack.length - 1; index > 0; index -= 1) {
        if (stack[index].tag === tag) {
          stack.length = index;
          break;
        }
      }
      continue;
    }

    if (DROPPED.has(tag)) {
      if (!match[0].endsWith("/>")) dropping = tag;
      continue;
    }
    if (CLOSES_P.has(tag) && top().tag === "p") stack.pop();

    const element: ElementNode = { tag, attrs: parseAttributes(match[2] ?? ""), children: [] };
    top().children.push(element);
    if (!VOID.has(tag) && !match[0].endsWith("/>")) stack.push(element);
  }
  addText(html.slice(last));

  return root.children;
}

export function serializeHtml(nodes: readonly HtmlNode[]): string {
  return nodes
    .map((node) => {
      if (typeof node === "string") return node;
      const attrs = Object.entries(node.attrs)
        .map(([name, value]) => ` ${name}="${value.replace(/"/g, "&quot;")}"`)
        .join("");
      const open = `<${node.tag}${attrs}>`;
      return VOID.has(node.tag)
        ? open
        : `${open}${serializeHtml(node.children)}</${node.tag}>`;
    })
    .join("");
}
