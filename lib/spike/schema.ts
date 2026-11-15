import { z } from "zod";

const singleLine = (value: string) => !/[\r\n]/.test(value);

export const unlockSchema = z.object({
  key: z.string().min(1).max(1024),
});

export const mailboxIdSchema = z.object({
  mailbox_id: z.uuid(),
});

export const sendSpikeSchema = z.object({
  mailbox_id: z.uuid(),
  to: z.email().max(320),
  subject: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .refine(singleLine, "Subject must be a single line"),
  body: z.string().min(1).max(20_000),
});

export type SendSpikeInput = z.infer<typeof sendSpikeSchema>;
