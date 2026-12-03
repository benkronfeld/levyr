/**
 * Maps an applied writing patch onto wizard step overrides.
 *
 * Only fields present in the patch are considered, so an unchanged field never
 * materializes an override. A rewritten value that now equals the template
 * collapses back to `null`, which restores inheritance (and, for a subject,
 * the reply-in-thread meaning of a blank field).
 */

import { hasTemplateBodyContent } from "@/lib/templates/body";
import { isSameWritingHtml } from "@/lib/writing/apply";
import type { WritingApplyPatch } from "@/lib/writing/types";

import type { StepEditorValue } from "./steps";

export interface StepWritingTarget {
  mode: "template" | "custom";
  templateSubject: string | null;
  templateBody: string | null;
}

export function buildStepOverridePatch(
  target: StepWritingTarget,
  patch: WritingApplyPatch,
): Partial<Pick<StepEditorValue, "subject_override" | "body_override">> {
  const next: Partial<
    Pick<StepEditorValue, "subject_override" | "body_override">
  > = {};

  if (patch.subject !== undefined) {
    const subject = patch.subject.trim();
    if (target.mode === "custom") {
      next.subject_override = subject === "" ? null : subject;
    } else {
      const templateSubject = target.templateSubject?.trim() ?? "";
      next.subject_override = subject === templateSubject ? null : subject;
    }
  }

  if (patch.body !== undefined) {
    const body = patch.body;
    if (target.mode === "custom") {
      next.body_override = hasTemplateBodyContent(body) ? body : null;
    } else {
      const templateBody = target.templateBody ?? "";
      next.body_override =
        !hasTemplateBodyContent(body) || isSameWritingHtml(body, templateBody)
          ? null
          : body;
    }
  }

  return next;
}
