/** The name a company's logo is stored under. Pure and client-safe. */

import { normalizeCompanyName } from "@/lib/profile/match";

export function logoKey(name: string): string {
  return normalizeCompanyName(name).slice(0, 200);
}
