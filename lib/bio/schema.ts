import { z } from "zod";

/**
 * Optional body for the profile-bio routes. `regenerate` replaces a stored
 * bio instead of returning it; an absent body means a normal Generate.
 */
export const bioRequestSchema = z.object({
  regenerate: z.boolean().optional().default(false),
});

export type BioRequestInput = z.infer<typeof bioRequestSchema>;
