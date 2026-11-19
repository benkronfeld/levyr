/**
 * Pure thread-anchor decisions for the send path and the preview. Client-safe:
 * no server-only imports.
 *
 * A follow-up (step position > 0) with no subject of its own replies in the
 * Gmail thread of the enrollment's most recent sent email and reuses that
 * email's rendered subject. Every step that supplies its own subject starts a
 * new thread. The opener must always supply one.
 */

/** The two places a step's subject can come from. */
export interface SubjectSourceInput {
  templateSubject: string | null | undefined;
  subjectOverride: string | null | undefined;
}

/** The fields of the latest sent message that threading needs. */
export interface ThreadAnchor {
  threadId: string | null;
  rfc822MessageId: string | null;
  renderedSubject: string | null;
}

export interface ThreadPlanInput extends SubjectSourceInput {
  /** `sequence_steps.position`; only > 0 may inherit a subject. */
  stepPosition: number;
  /** Latest sent message for the enrollment, when one was read. */
  anchor: ThreadAnchor | null;
}

export type ThreadPlan =
  | { mode: "new_thread" }
  | {
      mode: "reply";
      /** The anchor's rendered subject, reused for the reply. */
      subject: string;
      threadId: string;
      /** Omitted when the anchor has no stored RFC 822 Message-ID. */
      inReplyTo: string | null;
      references: string[];
    }
  | { mode: "missing_anchor" };

function nonBlank(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

/** True when the step's template or override supplies a subject. */
export function hasSubjectSource(input: SubjectSourceInput): boolean {
  return (
    nonBlank(input.templateSubject) !== null ||
    nonBlank(input.subjectOverride) !== null
  );
}

/**
 * Decides whether a send starts a new thread or replies in the latest sent
 * thread. A blank subject on the opener is not valid, so it falls through to
 * the renderer's `empty_subject` failure rather than inheriting a subject.
 */
export function resolveThreadPlan(input: ThreadPlanInput): ThreadPlan {
  if (hasSubjectSource(input)) return { mode: "new_thread" };
  if (input.stepPosition <= 0) return { mode: "new_thread" };

  const anchor = input.anchor;
  const subject = anchor === null ? null : nonBlank(anchor.renderedSubject);
  const threadId =
    anchor === null || anchor.threadId === null
      ? null
      : nonBlank(anchor.threadId);

  if (subject === null || threadId === null) {
    return { mode: "missing_anchor" };
  }

  const rfc822 = anchor === null ? null : nonBlank(anchor.rfc822MessageId);

  return {
    mode: "reply",
    subject,
    threadId,
    inReplyTo: rfc822,
    references: rfc822 === null ? [] : [rfc822],
  };
}
