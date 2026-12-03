/**
 * Comparing a suggestion with the draft it came from, so an Apply only writes
 * fields whose text actually changed. Client-safe and shared by both authoring
 * surfaces.
 */

import type {
  WritingApplyPatch,
  WritingSnapshot,
  WritingSuggestion,
} from "./types";

/** Subjects are single lines; surrounding whitespace never counts as a change. */
export function normalizeWritingSubject(value: string): string {
  return value.trim();
}

/** Exact (trimmed) equality: reflowed markup still counts as a change. */
export function isSameWritingBody(a: string, b: string): boolean {
  return a.trim() === b.trim();
}

/**
 * Equality ignoring whitespace between tags, for deciding whether a rewritten
 * body is really the template's own body and can collapse to "inherit".
 */
export function isSameWritingHtml(a: string, b: string): boolean {
  return collapseMarkupWhitespace(a) === collapseMarkupWhitespace(b);
}

function collapseMarkupWhitespace(value: string): string {
  return value.replace(/>\s+</g, "><").trim();
}

/** Only the fields whose text differs; unchanged fields are left alone. */
export function writingPatch(
  snapshot: WritingSnapshot,
  suggestion: WritingSuggestion,
): WritingApplyPatch {
  const patch: WritingApplyPatch = {};

  if (
    normalizeWritingSubject(suggestion.subject) !==
    normalizeWritingSubject(snapshot.subject)
  ) {
    patch.subject = suggestion.subject;
  }

  if (!isSameWritingBody(suggestion.body, snapshot.body)) {
    patch.body = suggestion.body;
  }

  return patch;
}

export function isNoChangeWritingPatch(patch: WritingApplyPatch): boolean {
  return patch.subject === undefined && patch.body === undefined;
}

/** False once the user has edited either field since the check ran. */
export function isWritingSnapshotCurrent(
  current: WritingSnapshot,
  snapshot: WritingSnapshot,
): boolean {
  return (
    normalizeWritingSubject(current.subject) ===
      normalizeWritingSubject(snapshot.subject) &&
    isSameWritingBody(current.body, snapshot.body)
  );
}
