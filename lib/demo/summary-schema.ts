/** Request of `POST /api/demo/summary`. Client-safe. */

import { z } from "zod";

export const SUMMARY_BATCH = 20;
export const SUMMARY_TEXT_CHARS = 600;

export const demoSummarySchema = z.strictObject({
  emails: z
    .array(
      z.strictObject({
        from: z.enum(["me", "them"]),
        subject: z.string().max(200),
        text: z.string().max(SUMMARY_TEXT_CHARS),
      }),
    )
    .min(1)
    .max(SUMMARY_BATCH),
});

export type DemoSummaryEmail = z.infer<
  typeof demoSummarySchema
>["emails"][number];
