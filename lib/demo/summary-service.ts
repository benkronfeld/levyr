import "server-only";

import { generateJson, isDeepseekConfigured } from "@/lib/ai/deepseek";
import { SUMMARY_INSTRUCTIONS, SUMMARY_SCHEMA } from "@/lib/profile/summarize";
import { acceptSummary } from "@/lib/profile/summary";

import { reserveBudget } from "./budget";
import { DEMO_MODEL, DemoChatError } from "./chat-service";
import { trackSpend } from "./spend";
import type { DemoSummaryEmail } from "./summary-schema";

/**
 * The app's history summaries for emails a demo visitor wrote, paid from their
 * credit. Nothing is stored or logged but amounts and token counts.
 */

/** Above what one full batch can cost at peak prices. */
export const SUMMARY_HOLD_USD = 0.02;

export async function summarizeDemoEmails(
  inviteId: string,
  emails: readonly DemoSummaryEmail[],
): Promise<{ summaries: (string | null)[] }> {
  if (!isDeepseekConfigured() || process.env.DEEPSEEK_MODEL !== DEMO_MODEL) {
    throw new DemoChatError("chat_unavailable");
  }
  const hold = await reserveBudget(inviteId, SUMMARY_HOLD_USD);
  if (hold.status === "invalid") {
    throw new DemoChatError("demo_access_blocked");
  }
  if (hold.status === "exhausted") {
    throw new DemoChatError("demo_credit_exhausted");
  }

  const { summaries } = await trackSpend(hold.charge_id, () =>
    generateJson({
      schema: SUMMARY_SCHEMA,
      instructions: SUMMARY_INSTRUCTIONS,
      prompt: JSON.stringify(
        emails.map((email, index) => ({ n: index + 1, ...email })),
      ),
    }),
  );

  return {
    summaries: emails.map((_, index) => {
      const found = summaries.find((row) => row.n === index + 1);
      return found ? acceptSummary(found.summary) : null;
    }),
  };
}
