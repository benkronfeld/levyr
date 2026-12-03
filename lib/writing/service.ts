import "server-only";

import {
  AiProviderError,
  generateJson,
  isDeepseekConfigured,
} from "@/lib/ai/deepseek";

import { guardWritingSuggestion } from "./guard";
import { buildWritingCheckPrompt, writingCheckInstructions } from "./prompts";
import { writingSuggestionSchema, type WritingCheckInput } from "./schema";
import type { WritingCheckOutcome } from "./types";

/**
 * One copy-edit call. A missing key is reported before any paid call, and a
 * model failure degrades to a reason the dialog can explain. The SDK's
 * `maxRetries: 0` means one user action costs exactly one call.
 */
export async function checkWriting(
  input: WritingCheckInput,
): Promise<WritingCheckOutcome> {
  if (!isDeepseekConfigured()) {
    return { status: "failed", reason: "not_configured" };
  }

  let suggestion;
  try {
    suggestion = await generateJson({
      schema: writingSuggestionSchema,
      instructions: writingCheckInstructions(input.tone),
      prompt: buildWritingCheckPrompt({
        subject: input.subject,
        body: input.body,
      }),
      temperature: 0.3,
    });
  } catch (error) {
    // Log the provider kind only; never the draft's subject or body.
    console.error(
      "writing check failed:",
      error instanceof AiProviderError ? error.kind : "unknown_error",
    );
    return { status: "failed", reason: "model_failed" };
  }

  const guarded = guardWritingSuggestion({
    subject: input.subject,
    body: input.body,
    suggestion,
  });

  if (guarded.issues.length > 0) {
    console.error(
      "writing rewrite rejected:",
      guarded.issues.map((issue) => issue.code).join(","),
    );
    return { status: "rejected", issues: guarded.issues };
  }

  return {
    status: "ok",
    subject: guarded.suggestion.subject,
    body: guarded.suggestion.body,
  };
}
