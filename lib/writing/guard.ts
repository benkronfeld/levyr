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

/** Quote-aware `>` search, so an attribute value like `title="a > b"` works. */
function findTagEnd(html: string, from: number): number {
  let quote: string | null = null;

  for (let index = from; index < html.length; index += 1) {
    const char = html[index];
    if (quote !== null) {
      if (char === quote) quote = null;
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === ">") {
      return index;
    }
  }

  return -1;
}

function parseAttributes(source: string): Record<string, string> {
  const attributes: Record<string, string> = {};
  const pattern =
    /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

  let match: RegExpExecArray | null;
  while ((match = pattern.exec(source)) !== null) {
    attributes[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? "";
  }

  return attributes;
}

function parseHtml(html: string): ParsedTag[] {
  const tags: ParsedTag[] = [];
  let cursor = 0;

  while (cursor < html.length) {
    const open = html.indexOf("<", cursor);
    if (open === -1) break;

    if (html.startsWith("<!--", open)) {
      const commentEnd = html.indexOf("-->", open + 4);
      cursor = commentEnd === -1 ? html.length : commentEnd + 3;
      continue;
    }

    const end = findTagEnd(html, open + 1);
    if (end === -1) break;

    const raw = html.slice(open + 1, end).trim();
    cursor = end + 1;
    if (raw === "" || raw.startsWith("!") || raw.startsWith("?")) continue;

    const closing = raw.startsWith("/");
    let inner = closing ? raw.slice(1).trim() : raw;
    const selfClosing = inner.endsWith("/");
    if (selfClosing) inner = inner.slice(0, -1).trim();

    const nameMatch = /^([a-zA-Z][a-zA-Z0-9-]*)/.exec(inner);
    if (nameMatch === null) continue;

    const name = nameMatch[1].toLowerCase();
    tags.push({
      name,
      kind: closing
        ? "close"
        : VOID_ELEMENTS.has(name) || selfClosing
          ? "void"
          : "open",
      attributes: parseAttributes(inner.slice(nameMatch[0].length)),
    });
  }

  return tags;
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
  const normalized = value.trim().toLowerCase();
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
  if (originalLinks.join("\u0000") !== suggestionLinks.join("\u0000")) {
    pushIssue(issues, "body", "link_changed");
  }

  const originalImages = attributeValues(originalTags, "img", "src");
  const suggestionImages = attributeValues(suggestionTags, "img", "src");
  if (originalImages.join("\u0000") !== suggestionImages.join("\u0000")) {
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
