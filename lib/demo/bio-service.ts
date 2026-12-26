import "server-only";

import { writeCompanyBio, writePersonBio } from "@/lib/bio/service";
import { searchTavily } from "@/lib/providers/tavily";

import { metered } from "./find-service";
import { pickPublicEmail } from "./public-email";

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
    charge();
    const { bio } =
      input.kind === "company"
        ? await writeCompanyBio({ name: input.name, domain: input.domain })
        : await writePersonBio({
            fullName: input.name,
            company: input.company,
            domain: input.domain,
          });
    const email =
      input.findEmail && input.domain !== null
        ? await publicEmail(input.name, input.domain)
        : null;
    return { bio, email };
  });
}
