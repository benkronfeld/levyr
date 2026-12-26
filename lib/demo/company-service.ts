import "server-only";

import { emailWebsite } from "@/lib/companies/email-website";
import { findCompanyFacts } from "@/lib/companies/enrich";
import { isCompanyName, searchWebsite } from "@/lib/companies/ensure";
import { companyFromEmail } from "@/lib/companies/from-email";
import { logoForSite } from "@/lib/companies/logo-lookup";
import { pickOfficialSite } from "@/lib/companies/official-site";
import { autoTags } from "@/lib/companies/tags";
import type { CompanyLogo } from "@/lib/companies/types";
import { searchTavily } from "@/lib/providers/tavily";

import { blankCompany, type DemoCompany } from "./company";
import { metered } from "./find-service";

/**
 * The demo's version of the app's company build: the same searches and logo
 * rendering, within the visitor's limits, returned to the tab and never stored.
 */

export interface DemoCompanyInput {
  inviteId: string;
  name: string | null;
  email: string | null;
  job_title: string | null;
  location: string | null;
  /** A company typed by hand: only its logo is looked for. */
  logoOnly: boolean;
  /** Its website, or the domain a contact was added by. */
  website: string | null;
  existingTags: string[];
}

async function logoFor(website: string | null): Promise<CompanyLogo> {
  const logo = website === null ? null : await logoForSite(website);
  return logo === null
    ? { src: null, background: null }
    : { src: logo.data, background: logo.background };
}

export async function findDemoCompany(
  input: DemoCompanyInput,
): Promise<DemoCompany> {
  const name = input.name ?? (await companyFromEmail(input.email));
  if (name === null || !isCompanyName(name)) return blankCompany(name);

  return metered(input.inviteId, async (_ask, charge) => {
    if (input.logoOnly) {
      let website = input.website;
      if (website === null) {
        const { results } = await searchTavily({
          query: `${name} official website`,
          maxResults: 8,
        });
        website = pickOfficialSite(name, results);
      }
      return { ...blankCompany(name), logo: await logoFor(website) };
    }

    // `website` here is the domain the contact was added by.
    let website = emailWebsite(name, [
      input.email,
      input.website === null ? null : `@${input.website}`,
    ]);
    if (website === null) {
      charge();
      const { email, job_title, location } = input;
      ({ website } = await searchWebsite({
        name,
        people: [{ email, job_title, location }],
        row: null,
      }));
    }
    // Unsure of the site means unsure of everything about it.
    if (website === null) return blankCompany(name);

    charge();
    const [facts, logo] = await Promise.all([
      findCompanyFacts({ name, website, existingTags: input.existingTags }),
      logoFor(website),
    ]);
    return {
      name,
      website,
      location: facts.location,
      industry: facts.industry,
      size: facts.size,
      linkedin_url: facts.linkedin_url,
      tags: autoTags(facts.tags, input.existingTags, facts.industry),
      logo,
    };
  });
}
