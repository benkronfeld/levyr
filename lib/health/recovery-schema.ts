/** Request and response of `POST /api/health/recovery`. Client-safe. */

import { z } from "zod";

export const recoveryRequestSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.enum([
      "reconcile_message",
      "requeue_message",
      "reactivate_enrollment",
    ]),
    id: z.uuid(),
  }),
  z.object({ action: z.literal("rerun_poll") }),
]);

export type RecoveryRequest = z.infer<typeof recoveryRequestSchema>;

/** `message` is a fixed, plain sentence shown to the owner. */
export interface RecoveryResult {
  outcome: "done" | "refused";
  message: string;
}

/** `PATCH /api/health/errors/:id` */
export const errorActionSchema = z.object({
  action: z.enum(["resolve", "acknowledge"]),
});
