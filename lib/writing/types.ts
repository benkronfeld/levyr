/**
 * Shared types for the writing check. Client-safe: no server-only imports.
 */

export const WRITING_TONES = ["formal", "friendly", "concise"] as const;
export type WritingTone = (typeof WRITING_TONES)[number];

export const DEFAULT_WRITING_TONE: WritingTone = "formal";

export const WRITING_TONE_OPTIONS: readonly {
  value: WritingTone;
  label: string;
}[] = [
  { value: "formal", label: "Formal" },
  { value: "friendly", label: "Friendly" },
  { value: "concise", label: "Concise" },
];

/** Only the fields whose text actually changed. */
export interface WritingApplyPatch {
  subject?: string;
  body?: string;
}

export type WritingIssueField = "subject" | "body";

export type WritingIssueCode =
  | "empty_body"
  | "empty_subject"
  | "invented_subject"
  | "token_missing"
  | "token_changed"
  | "token_added"
  | "tag_mismatch"
  | "link_changed"
  | "image_changed"
  | "disallowed_tag"
  | "unsafe_attribute"
  | "subject_too_long"
  | "body_too_long"
  | "new_url"
  | "new_fact"
  | "length_shift";

/** Static copy: never contains any of the email's or the model's text. */
export const WRITING_ISSUE_MESSAGES: Record<WritingIssueCode, string> = {
  empty_body: "The rewrite came back empty.",
  empty_subject: "The rewrite dropped the subject.",
  invented_subject: "The rewrite invented a subject where there was none.",
  token_missing: "A template attribute went missing.",
  token_changed: "A template attribute was changed.",
  token_added: "The rewrite added a template attribute.",
  tag_mismatch: "The formatting changed.",
  link_changed: "A link changed.",
  image_changed: "An image changed.",
  disallowed_tag: "The rewrite added unsupported HTML.",
  unsafe_attribute: "The rewrite added unsafe HTML.",
  subject_too_long: "The subject is too long.",
  body_too_long: "The body is too long.",
  new_url: "The rewrite added a URL.",
  new_fact: "The rewrite added a number or email address.",
  length_shift: "The rewrite changed the email's length too much.",
};

export interface WritingIssue {
  field: WritingIssueField;
  code: WritingIssueCode;
  message: string;
}

export interface WritingSuggestion {
  subject: string;
  body: string;
}

/** The draft exactly as it was when the check ran. */
export interface WritingSnapshot {
  subject: string;
  body: string;
}

export type WritingFailureReason = "not_configured" | "model_failed";

export type WritingCheckOutcome =
  | { status: "ok"; subject: string; body: string }
  | { status: "rejected"; issues: WritingIssue[] }
  | { status: "failed"; reason: WritingFailureReason };
