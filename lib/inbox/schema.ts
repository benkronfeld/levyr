import { z } from "zod";

import { hasTemplateBodyContent } from "@/lib/templates/body";

/** Gmail thread ids are opaque tokens: hex-ish, occasionally with `-`/`_`. */
export const threadIdSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{1,128}$/, "That thread id is not valid.");

const shownList = z.array(z.string().max(320)).max(200);

/**
 * Which reply the owner chose. It never supplies an address to send to: `email`
 * must be on the thread, and `shown` (what the composer displayed) is only
 * compared with what the server resolves.
 */
export const replyRecipientsSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("reply"), shown: shownSchema() }),
  z.object({ mode: z.literal("reply_all"), shown: shownSchema() }),
  z.object({
    mode: z.literal("only"),
    email: z.string().max(320),
    shown: shownSchema(),
  }),
]);

function shownSchema() {
  return z.object({ to: shownList, cc: shownList }).optional();
}

export type ReplyRecipientsInput = z.infer<typeof replyRecipientsSchema>;

/** Rich HTML reply body from the Inbox composer. */
export const replyBodySchema = z.object({
  body: z
    .string()
    .max(50_000, "Keep the reply under 50,000 characters.")
    .refine(hasTemplateBodyContent, "Write a reply first."),
  /** Browser-generated idempotency key; a repeated POST returns the same row. */
  client_token: z.uuid("That reply token is not valid."),
  /** Absent means a plain Reply. */
  recipients: replyRecipientsSchema.optional(),
});

export type ReplyBodyInput = z.infer<typeof replyBodySchema>;
