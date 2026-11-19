import { z } from "zod";

import { hasTemplateBodyContent } from "@/lib/templates/body";

/** Gmail thread ids are opaque tokens: hex-ish, occasionally with `-`/`_`. */
export const threadIdSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{1,128}$/, "That thread id is not valid.");

/** Rich HTML reply body from the Inbox composer. */
export const replyBodySchema = z.object({
  body: z
    .string()
    .max(50_000, "Keep the reply under 50,000 characters.")
    .refine(hasTemplateBodyContent, "Write a reply first."),
  /** Browser-generated idempotency key; a repeated POST returns the same row. */
  client_token: z.uuid("That reply token is not valid."),
});

export type ReplyBodyInput = z.infer<typeof replyBodySchema>;
