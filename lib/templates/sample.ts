/**
 * Built-in preview lead. The only source of `website`: the `leads` table has
 * no website column, so real leads render `{{website}}` as missing.
 * Client-safe: no server-only imports.
 */

import type { TemplateSampleLead } from "./types";

export const SAMPLE_LEAD: TemplateSampleLead = {
  full_name: "Jordan Ellis",
  first_name: "Jordan",
  last_name: "Ellis",
  company: "Northwind Labs",
  job_title: "Head of Partnerships",
  website: "northwindlabs.com",
};
