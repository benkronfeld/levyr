import "server-only";

import { writeCompanyBio, writePersonBio } from "@/lib/bio/service";
import { isDisplayableStatus } from "@/lib/finder/types";
import { searchTavily } from "@/lib/providers/tavily";

import { BUILD_HOLD_USD, DemoFindError, metered } from "./find-service";
import { demoFindPerson } from "./finder";
import { pickPublicEmail } from "./public-email";
import { searchMeter } from "./search-meter";

/**
 * The demo's bios, written as the app writes them, and for a person a work
 * address the web states. Returned to the tab and never stored.
 */

export interface DemoBioInput {
  inviteId: string;
  kind: "person" | "company";
  name: string;
  company: string | null;
  domain: string | null;
  findEmail: boolean;
}

export interface DemoBio {
  bio: string | null;
  email: string | null;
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

export async function findDemoBio(input: DemoBioInput): Promise<DemoBio> {
  return metered(input.inviteId, BUILD_HOLD_USD, async () => {
    // The email is started first, so it gets the searches left before the bio.
    const lookingUp = async (): Promise<string | null> => {
      if (!input.findEmail || input.domain === null) return null;
      const person = await demoFindPerson({
        fullName: input.name,
        domain: input.domain,
      });
      return person !== null && isDisplayableStatus(person.status)
        ? person.email
        : publicEmail(input.name, input.domain);
    };
    const [email, { bio }] = await Promise.all([
      lookingUp(),
      input.kind === "company"
        ? writeCompanyBio({
            name: input.name,
            domain: input.domain,
          })
        : writePersonBio({
            fullName: input.name,
            company: input.company,
            domain: input.domain,
          }),
    ]);
    // The writer reports a refused search as no result; say what it was.
    if (bio === null && email === null && searchMeter.getStore()?.exhausted) {
      throw new DemoFindError("demo_search_exhausted");
    }
    return { bio, email };
  });
}
