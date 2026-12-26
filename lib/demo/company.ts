/** What the demo's company lookup answers. Client-safe. */

import type { CompanyLogo } from "@/lib/companies/types";

export interface DemoCompany {
  /** Null when neither a name nor a work address pointed at a company. */
  name: string | null;
  website: string | null;
  location: string | null;
  industry: string | null;
  size: string | null;
  linkedin_url: string | null;
  tags: string[];
  logo: CompanyLogo;
}

export function blankCompany(name: string | null): DemoCompany {
  return {
    name,
    website: null,
    location: null,
    industry: null,
    size: null,
    linkedin_url: null,
    tags: [],
    logo: { src: null, background: null },
  };
}
