import "server-only";

import { isDisplayableStatus } from "@/lib/finder/types";
import { searchTavily } from "@/lib/providers/tavily";

import { BUILD_HOLD_USD, DemoFindError, metered } from "./find-service";
import { demoFindPerson } from "./finder";
import { pickPublicEmail } from "./public-email";
import { searchMeter } from "./search-meter";

/**
 * A person's work address on the public demo: the finder, else an address the
 * web states. Returned to the tab and never stored.
 */

export interface DemoEmailInput {
  inviteId: string;
  name: string;
  domain: string;
}

async function publicEmail(
  fullName: string,
  domain: string,
): Promise<string | null> {
  for (const query of [
    `"${fullName}" email "@${domain}"`,
    `"${fullName}" ${domain} contact`,
  ]) {
    try {
      const { results } = await searchTavily({ query, maxResults: 10 });
      const email = pickPublicEmail(
        results.map((result) => `${result.title} ${result.content}`),
        fullName,
        domain,
      );
      if (email !== null) return email;
    } catch {
      return null;
    }
  }
  return null;
}

export async function findDemoEmail(
  input: DemoEmailInput,
): Promise<{ email: string | null }> {
  return metered(input.inviteId, BUILD_HOLD_USD, async () => {
    const person = await demoFindPerson({
      fullName: input.name,
      domain: input.domain,
    });
    const email =
      person !== null && isDisplayableStatus(person.status)
        ? person.email
        : await publicEmail(input.name, input.domain);
    // A refused search reads as no result; say what it was.
    if (email === null && searchMeter.getStore()?.exhausted) {
      throw new DemoFindError("demo_search_exhausted");
    }
    return { email };
  });
}
