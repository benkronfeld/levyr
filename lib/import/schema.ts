import { z } from "zod";

export const linkedinUrlBodySchema = z.object({
  linkedin_url: z
    .string()
    .trim()
    .min(1, "Paste a LinkedIn URL.")
    .max(500, "URL must be 500 characters or fewer."),
});

export type LinkedInUrlBody = z.infer<typeof linkedinUrlBodySchema>;
