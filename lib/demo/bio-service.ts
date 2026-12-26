import "server-only";

import { writeCompanyBio, writePersonBio } from "@/lib/bio/service";
import { searchTavily } from "@/lib/providers/tavily";

import { DemoFindError, metered } from "./find-service";
import { demoFinderEmail } from "./finder";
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
  return metered(input.inviteId, async (_ask, charge) => {
    const { bio } =
      input.kind === "company"
        ? await writeCompanyBio({
            name: input.name,
            domain: input.domain,
            onModel: charge,
          })
        : await writePersonBio({
            fullName: input.name,
            company: input.company,
            domain: input.domain,
            onModel: charge,
          });
    // The writer reports a refused search as no result; say what it was.
    if (bio === null && searchMeter.getStore()?.exhausted) {
      throw new DemoFindError("demo_search_exhausted");
    }
    const email =
      input.findEmail && input.domain !== null
        ? ((await demoFinderEmail(input.name, input.domain)) ??
          (await publicEmail(input.name, input.domain)))
        : null;
    return { bio, email };
  });
}
