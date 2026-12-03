/**
 * Validates a model rewrite against the draft it came from.
 *
 * The model may change only human-readable words. The HTML tag sequence, link
 * targets, image sources, and `{{attribute}}` tokens must come back unchanged,
 * so a grammar fix can never restructure an email, repoint a link, or alter
 * what an attribute renders. Content checks also reject a rewrite that
 * introduces a URL, a multi-digit number, or an email address.
 *
 * Client-safe: pure string work, no network or environment access.
 */

import { hasTemplateBodyContent, templateBodyText } from "@/lib/templates/body";
import { scanTemplateTokens } from "@/lib/templates/render";

import { WRITING_BODY_MAX, WRITING_SUBJECT_MAX } from "./schema";
import {
  WRITING_ISSUE_MESSAGES,
  type WritingIssue,
  type WritingIssueCode,
  type WritingIssueField,
  type WritingSuggestion,
} from "./types";

interface ParsedTag {
  name: string;
  kind: "open" | "close" | "void";
  attributes: Record<string, string>;
  /** A repeated attribute name: browsers keep the first value, so it is unsafe. */
  duplicateAttributes: boolean;
}

const VOID_ELEMENTS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "source",
  "track",
  "wbr",
]);

const UNSAFE_TAGS = new Set([
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "form",
  "meta",
  "link",
  "base",
  "svg",
]);

const BASIC_ENTITIES: readonly [RegExp, string][] = [
  [/&amp;/g, "&"],
  [/&lt;/g, "<"],
  [/&gt;/g, ">"],
  [/&quot;/g, '"'],
  [/&#39;/g, "'"],
  [/&nbsp;/g, " "],
];

function decodeEntities(value: string): string {
  let decoded = value;
  for (const [pattern, replacement] of BASIC_ENTITIES) {
    decoded = decoded.replace(pattern, replacement);
  }
  return decoded;
}

/** Removes a model-supplied fenced-code wrapper, if there is one. */
function stripFences(value: string): string {
  const trimmed = value.trim();
  if (!trimmed.startsWith("```")) return trimmed;

  const match = /^```[^\n]*\n([\s\S]*?)\n?```$/.exec(trimmed);
  return match === null ? trimmed : match[1].trim();
}

function normalizeSubject(value: string): string {
  return decodeEntities(stripFences(value).replace(/[\r\n]+/g, " ")).trim();
}

/**
 * Normalized `{{attribute|fallback}}` tokens: attribute case and surrounding
 * whitespace are ignored because the renderer ignores them; fallback text is
 * compared exactly because it can change what is sent.
 */
function normalizedTokens(text: string): string[] {
  return scanTemplateTokens(text).map((token) => {
    const inner = token.slice(2, -2);
    const pipe = inner.indexOf("|");
    const attribute = (pipe === -1 ? inner : inner.slice(0, pipe))
      .trim()
      .toLowerCase();
    const fallback = pipe === -1 ? "" : inner.slice(pipe + 1).trim();
    return fallback === ""
      ? `{{${attribute}}}`
      : `{{${attribute}|${fallback}}}`;
  });
}

function countValues(values: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const value of values) {
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
}

function tokenIssue(
  original: readonly string[],
  rewrite: readonly string[],
): WritingIssueCode | null {
  if (
    original.length === rewrite.length &&
    original.every((token, index) => token === rewrite[index])
  ) {
    return null;
  }

  const originalCounts = countValues(original);
  const rewriteCounts = countValues(rewrite);

  let missing = false;
  let added = false;
  for (const [token, count] of originalCounts) {
    if ((rewriteCounts.get(token) ?? 0) < count) missing = true;
  }
  for (const [token, count] of rewriteCounts) {
    if ((originalCounts.get(token) ?? 0) < count) added = true;
  }

  if (missing && added) return "token_changed";
  if (missing) return "token_missing";
  if (added) return "token_added";
  return "token_changed";
}

/** HTML's ASCII whitespace: tab, LF, FF, CR, and space (never Unicode `\s`). */
function isHtmlSpace(char: string): boolean {
  return (
    char === " " ||
    char === "\t" ||
    char === "\n" ||
    char === "\f" ||
    char === "\r"
  );
}

type TagScanState =
  | "tagName"
  | "beforeAttribute"
  | "attributeName"
  | "afterAttributeName"
  | "beforeAttributeValue"
  | "quotedValue"
  | "unquotedValue"
  | "selfClosing";

/**
 * The `>` that ends a start/end tag, tracked through the tag, attribute, and
 * self-closing states a browser uses. The tag name keeps `=` and quotes as
 * ordinary characters, a `=` inside an unquoted value does not start a new
 * value, and quotes only delimit a value right after `=`, so malformed markup
 * cannot make the scan swallow a later `>` and hide a tag.
 */
function findTagEnd(html: string, from: number): number {
  // An end tag starts with `/`; consume it, then scan the name.
  let index = html[from] === "/" ? from + 1 : from;
  let state: TagScanState = "tagName";
  let quote = "";

  for (; index < html.length; index += 1) {
    const char = html[index] ?? "";

    switch (state) {
      case "tagName":
        if (char === ">") return index;
        if (isHtmlSpace(char)) state = "beforeAttribute";
        else if (char === "/") state = "selfClosing";
        break;
      case "beforeAttribute":
        if (char === ">") return index;
        if (isHtmlSpace(char)) break;
        if (char === "/") state = "selfClosing";
        else state = "attributeName";
        break;
      case "attributeName":
        if (char === ">") return index;
        if (isHtmlSpace(char)) state = "afterAttributeName";
        else if (char === "=") state = "beforeAttributeValue";
        else if (char === "/") state = "selfClosing";
        break;
      case "afterAttributeName":
        if (char === ">") return index;
        if (isHtmlSpace(char)) break;
        if (char === "=") state = "beforeAttributeValue";
        else if (char === "/") state = "selfClosing";
        else state = "attributeName";
        break;
      case "beforeAttributeValue":
        if (char === ">") return index;
        if (isHtmlSpace(char)) break;
        if (char === '"' || char === "'") {
          quote = char;
          state = "quotedValue";
        } else {
          state = "unquotedValue";
        }
        break;
      case "quotedValue":
        if (char === quote) state = "beforeAttribute";
        break;
      case "unquotedValue":
        if (char === ">") return index;
        if (isHtmlSpace(char)) state = "beforeAttribute";
        break;
      case "selfClosing":
        if (char === ">") return index;
        // Reconsume in before-attribute-name: whitespace and `/` stay there;
        // anything else starts a new attribute name.
        if (isHtmlSpace(char) || char === "/") state = "beforeAttribute";
        else state = "attributeName";
        break;
    }
  }

  return -1;
}

function parseAttributes(source: string): {
  attributes: Record<string, string>;
  duplicate: boolean;
} {
  const attributes: Record<string, string> = {};
  let duplicate = false;
  let index = 0;

  while (index < source.length) {
    while (
      index < source.length &&
      (isHtmlSpace(source[index] ?? "") || source[index] === "/")
    ) {
      index += 1;
    }
    if (index >= source.length) break;

    // A name starts at a real boundary. The first character belongs to the
    // name even when it is `=`, a quote, or `<` (a browser keeps those); `=`,
    // `/`, `>`, and ASCII whitespace end it. Starting a match mid-token would
    // let `"href=…` masquerade as a real href.
    let name = source[index] ?? "";
    index += 1;
    while (index < source.length) {
      const char = source[index] ?? "";
      if (isHtmlSpace(char) || char === "=" || char === "/" || char === ">") {
        break;
      }
      name += char;
      index += 1;
    }

    while (index < source.length && isHtmlSpace(source[index] ?? "")) {
      index += 1;
    }

    // An unquoted value runs to ASCII whitespace (the scanned tag already
    // ends at its `>`), exactly as the browser keeps `=`, quotes, `<`, and
    // Unicode spaces inside it.
    let value = "";
    if (source[index] === "=") {
      index += 1;
      while (index < source.length && isHtmlSpace(source[index] ?? "")) {
        index += 1;
      }
      const quote = source[index];
      if (quote === '"' || quote === "'") {
        index += 1;
        const start = index;
        while (index < source.length && source[index] !== quote) index += 1;
        value = source.slice(start, index);
        if (source[index] === quote) index += 1;
      } else if (quote !== undefined && quote !== ">") {
        const start = index;
        while (
          index < source.length &&
          !isHtmlSpace(source[index] ?? "") &&
          source[index] !== ">"
        ) {
          index += 1;
        }
        value = source.slice(start, index);
      }
      // `undefined` (or a stray `>`) means the tag ended right after `=`;
      // the browser keeps the attribute with an empty value.
    }

    const key = name.toLowerCase();
    // Browsers keep the first occurrence of a repeated attribute; the map
    // keeps the last, so a duplicate could hide an unsafe value from the
    // checks. Reject duplicates rather than pick a winner.
    if (Object.prototype.hasOwnProperty.call(attributes, key)) duplicate = true;
    attributes[key] = value;
  }

  return { attributes, duplicate };
}

/** Index just past the comment terminator at or after `from`, or -1. */
function commentEnd(html: string, from: number): number {
  const dash = html.indexOf("-->", from);
  const bang = html.indexOf("--!>", from);

  let end = -1;
  if (dash !== -1) end = dash + 3;
  if (bang !== -1) {
    const bangEnd = bang + 4;
    if (end === -1 || bangEnd < end) end = bangEnd;
  }
  return end;
}

function parseHtml(html: string): ParsedTag[] {
  const tags: ParsedTag[] = [];
  let cursor = 0;

  while (cursor < html.length) {
    const open = html.indexOf("<", cursor);
    if (open === -1) break;

    if (html.startsWith("<!--", open)) {
      // `<!-->` and `<!--->` close abruptly at the opener's own `>`; start the
      // search at the opener's hyphens so those terminators are found.
      const end = commentEnd(html, open + 2);
      // An unterminated comment is text to the end in a browser, but keep
      // scanning inside it so a later tag cannot hide from the checks.
      cursor = end === -1 ? open + 4 : end;
      continue;
    }

    // A `<` that cannot start a tag (`<<img>`, `<3`, a stray `<`) is text in
    // the browser; resume at the next character so a following tag is seen.
    const next = html[open + 1] ?? "";
    if (!/[A-Za-z/!?]/.test(next)) {
      cursor = open + 1;
      continue;
    }

    // `<!…`/`<?…` (other than a real comment) is a bogus comment in a
    // browser and ends at the first `>`, whatever quotes it contains.
    if (next === "!" || next === "?") {
      const end = html.indexOf(">", open + 1);
      cursor = end === -1 ? html.length : end + 1;
      continue;
    }

    // `</` not followed by a letter is a bogus comment ending at the first `>`.
    if (next === "/" && !/[A-Za-z]/.test(html[open + 2] ?? "")) {
      const end = html.indexOf(">", open + 1);
      cursor = end === -1 ? html.length : end + 1;
      continue;
    }

    const end = findTagEnd(html, open + 1);
    if (end === -1) break;

    const raw = html.slice(open + 1, end);
    cursor = end + 1;
    if (raw === "" || raw.startsWith("!") || raw.startsWith("?")) continue;

    const closing = raw.startsWith("/");
    const inner = closing ? raw.slice(1) : raw;

    // The tag name runs to ASCII whitespace, `/`, or `>`; a browser keeps
    // `=`, quotes, `<`, and Unicode spaces in an (unknown) name.
    let nameEnd = 0;
    while (nameEnd < inner.length) {
      const char = inner[nameEnd] ?? "";
      if (isHtmlSpace(char) || char === "/" || char === ">") break;
      nameEnd += 1;
    }
    if (nameEnd === 0) {
      // Not a tag after all; resume after the `<` so no later tag is skipped.
      cursor = open + 1;
      continue;
    }

    const name = inner.slice(0, nameEnd).toLowerCase();
    const parsed = parseAttributes(inner.slice(nameEnd));
    tags.push({
      name,
      // Only the HTML void elements are self-closing; a trailing `/` on any
      // other tag stays in its last unquoted value, as a browser keeps it.
      kind: closing ? "close" : VOID_ELEMENTS.has(name) ? "void" : "open",
      attributes: parsed.attributes,
      duplicateAttributes: parsed.duplicate,
    });
  }

  return tags;
}

/**
 * The text a mail client renders: everything outside tags and comments. A
 * template token that only survives inside a comment or an attribute is no
 * longer part of the visible message, so tokens are compared on this text.
 */
function visibleMarkupText(html: string): string {
  let text = "";
  let cursor = 0;

  while (cursor < html.length) {
    const open = html.indexOf("<", cursor);
    if (open === -1) {
      text += html.slice(cursor);
      break;
    }
    text += html.slice(cursor, open);

    if (html.startsWith("<!--", open)) {
      const end = commentEnd(html, open + 2);
      if (end === -1) break; // the rest is a comment
      cursor = end;
      continue;
    }

    const next = html[open + 1] ?? "";
    if (!/[A-Za-z/!?]/.test(next)) {
      text += "<";
      cursor = open + 1;
      continue;
    }

    if (next === "!" || next === "?") {
      const end = html.indexOf(">", open + 1);
      if (end === -1) break;
      cursor = end + 1;
      continue;
    }

    if (next === "/" && !/[A-Za-z]/.test(html[open + 2] ?? "")) {
      const end = html.indexOf(">", open + 1);
      if (end === -1) break;
      cursor = end + 1;
      continue;
    }

    const end = findTagEnd(html, open + 1);
    if (end === -1) break;
    cursor = end + 1;
  }

  return text;
}

function tagSignature(tags: readonly ParsedTag[]): string {
  return tags.map((tag) => `${tag.kind}:${tag.name}`).join("|");
}

function attributeValues(
  tags: readonly ParsedTag[],
  name: string,
  attribute: string,
): string[] {
  const values: string[] = [];
  for (const tag of tags) {
    if (tag.name !== name || tag.kind === "close") continue;
    const value = tag.attributes[attribute];
    if (value !== undefined) values.push(decodeEntities(value).trim());
  }
  return values;
}

function unsafeUrl(value: string): boolean {
  // A URL parser removes ASCII tab, LF, and CR before it reads the scheme.
  const normalized = value
    .replace(/[\t\n\r]/g, "")
    .trim()
    .toLowerCase();
  return (
    normalized.startsWith("javascript:") ||
    normalized.startsWith("vbscript:") ||
    normalized.startsWith("data:text/html")
  );
}

function hasUnsafeMarkup(tags: readonly ParsedTag[]): {
  tag: boolean;
  attribute: boolean;
} {
  let tag = false;
  let attribute = false;

  for (const item of tags) {
    if (UNSAFE_TAGS.has(item.name)) tag = true;
    if (item.duplicateAttributes) attribute = true;
    for (const [name, value] of Object.entries(item.attributes)) {
      if (
        /^on[a-z]/.test(name) ||
        name === "srcdoc" ||
        name === "style" ||
        name === "srcset"
      ) {
        attribute = true;
      }
      if (
        (name === "href" || name === "src" || name === "xlink:href") &&
        unsafeUrl(value)
      ) {
        attribute = true;
      }
    }
  }

  return { tag, attribute };
}

const URL_PATTERN = /(?:https?:\/\/|www\.)[^\s<>"'()]+/gi;
const EMAIL_PATTERN = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const NUMBER_PATTERN = /\d{2,}/g;

function matchesOf(text: string, pattern: RegExp): string[] {
  return [...text.matchAll(pattern)].map((match) => match[0]);
}

function urlsIn(text: string): string[] {
  return matchesOf(text, URL_PATTERN).map((value) =>
    value.replace(/[.,;:!?]+$/, ""),
  );
}

function emailsIn(text: string): string[] {
  return matchesOf(text, EMAIL_PATTERN);
}

function numbersIn(text: string): string[] {
  return matchesOf(text, NUMBER_PATTERN);
}

/** Order-sensitive equality that distinguishes `[""]` from `[]`. */
function sameValues(left: readonly string[], right: readonly string[]): boolean {
  return (
    left.length === right.length &&
    left.every((value, index) => value === right[index])
  );
}

function hasNewValue(
  original: readonly string[],
  rewrite: readonly string[],
): boolean {
  const known = new Set(original.map((value) => value.trim().toLowerCase()));
  return rewrite.some((value) => !known.has(value.trim().toLowerCase()));
}

function pushIssue(
  issues: WritingIssue[],
  field: WritingIssueField,
  code: WritingIssueCode,
): void {
  if (issues.some((issue) => issue.field === field && issue.code === code)) {
    return;
  }
  issues.push({ field, code, message: WRITING_ISSUE_MESSAGES[code] });
}

export interface WritingGuardResult {
  suggestion: WritingSuggestion;
  issues: WritingIssue[];
}

/** Checks one model rewrite, returning the normalized suggestion plus issues. */
export function guardWritingSuggestion(input: {
  subject: string;
  body: string;
  suggestion: WritingSuggestion;
}): WritingGuardResult {
  const issues: WritingIssue[] = [];
  const originalSubject = normalizeSubject(input.subject);
  const suggestionSubject = normalizeSubject(input.suggestion.subject);
  const originalBody = input.body.trim();
  const suggestionBody = stripFences(input.suggestion.body).trim();

  // Limits and visible content.
  if (suggestionSubject.length > WRITING_SUBJECT_MAX) {
    pushIssue(issues, "subject", "subject_too_long");
  }
  if (suggestionBody.length > WRITING_BODY_MAX) {
    pushIssue(issues, "body", "body_too_long");
  }
  if (!hasTemplateBodyContent(suggestionBody)) {
    pushIssue(issues, "body", "empty_body");
  }

  // A blank subject means "reply in the existing thread"; never invent one.
  if (originalSubject === "" && suggestionSubject !== "") {
    pushIssue(issues, "subject", "invented_subject");
  }
  if (originalSubject !== "" && suggestionSubject === "") {
    pushIssue(issues, "subject", "empty_subject");
  }

  const subjectTokenIssue = tokenIssue(
    normalizedTokens(originalSubject),
    normalizedTokens(suggestionSubject),
  );
  if (subjectTokenIssue !== null) {
    pushIssue(issues, "subject", subjectTokenIssue);
  }

  const bodyTokenIssue = tokenIssue(
    normalizedTokens(originalBody),
    normalizedTokens(suggestionBody),
  );
  if (bodyTokenIssue !== null) {
    pushIssue(issues, "body", bodyTokenIssue);
  }

  // A token can also be "kept" while being moved into a comment or attribute,
  // where it no longer renders. Compare the visible text as well.
  const bodyVisibleTokenIssue = tokenIssue(
    normalizedTokens(visibleMarkupText(originalBody)),
    normalizedTokens(visibleMarkupText(suggestionBody)),
  );
  if (bodyVisibleTokenIssue !== null) {
    pushIssue(issues, "body", bodyVisibleTokenIssue);
  }

  const originalTags = parseHtml(originalBody);
  const suggestionTags = parseHtml(suggestionBody);

  const unsafe = hasUnsafeMarkup(suggestionTags);
  if (unsafe.tag) pushIssue(issues, "body", "disallowed_tag");
  if (unsafe.attribute) pushIssue(issues, "body", "unsafe_attribute");

  if (tagSignature(originalTags) !== tagSignature(suggestionTags)) {
    pushIssue(issues, "body", "tag_mismatch");
  }

  const originalLinks = attributeValues(originalTags, "a", "href");
  const suggestionLinks = attributeValues(suggestionTags, "a", "href");
  if (!sameValues(originalLinks, suggestionLinks)) {
    pushIssue(issues, "body", "link_changed");
  }

  const originalImages = attributeValues(originalTags, "img", "src");
  const suggestionImages = attributeValues(suggestionTags, "img", "src");
  if (!sameValues(originalImages, suggestionImages)) {
    pushIssue(issues, "body", "image_changed");
  }

  // Content may be reworded but not extended with concrete new facts.
  const originalText = templateBodyText(originalBody);
  const suggestionText = templateBodyText(suggestionBody);

  if (hasNewValue(urlsIn(originalText), urlsIn(suggestionText))) {
    pushIssue(issues, "body", "new_url");
  }
  if (
    hasNewValue(emailsIn(originalText), emailsIn(suggestionText)) ||
    hasNewValue(numbersIn(originalText), numbersIn(suggestionText))
  ) {
    pushIssue(issues, "body", "new_fact");
  }

  if (hasNewValue(urlsIn(originalSubject), urlsIn(suggestionSubject))) {
    pushIssue(issues, "subject", "new_url");
  }
  if (
    hasNewValue(emailsIn(originalSubject), emailsIn(suggestionSubject)) ||
    hasNewValue(numbersIn(originalSubject), numbersIn(suggestionSubject))
  ) {
    pushIssue(issues, "subject", "new_fact");
  }

  // Guard against a wholesale replacement rather than a copy-edit.
  if (originalText.length >= 80) {
    if (
      suggestionText.length < originalText.length * 0.5 ||
      suggestionText.length > originalText.length * 2
    ) {
      pushIssue(issues, "body", "length_shift");
    }
  }

  return {
    suggestion: { subject: suggestionSubject, body: suggestionBody },
    issues,
  };
}
