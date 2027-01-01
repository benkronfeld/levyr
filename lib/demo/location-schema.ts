/** Request of `POST /api/demo/location`. Client-safe. */

import { z } from "zod";

export const demoLocationSchema = z.strictObject({
  location: z.string().trim().min(1).max(200),
  context: z.string().trim().max(200).nullable(),
});
