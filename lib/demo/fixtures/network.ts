/**
 * Real companies with fictional people and templates, as kept by Seymour, a
 * college sophomore studying computer science at Lehigh and looking
 * for startup internships. Every email
 * address is example.com; company facts are general and nothing claims a role
 * is open.
 */

import type { CompanyRow } from "@/lib/companies/types";
import type { LeadPriority } from "@/lib/leads/types";
import type { AudienceList, Folder } from "@/lib/lists/types";
import type { Tag } from "@/lib/tags/types";

import type { DemoLead, DemoTemplate, NetworkData } from "../types";
import { DEMO_LOGOS } from "./logos";
import { sampleBio } from "./sample-bio";

/** A fixed v4 UUID: `kind` names the table, `n` the row. */
function fixedId(kind: number, n: number): string {
  return `${kind}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
}

export const NETWORK_IDS = {
  folder: (n: number) => fixedId(1, n),
  list: (n: number) => fixedId(2, n),
  lead: (n: number) => fixedId(3, n),
  company: (n: number) => fixedId(4, n),
  tag: (n: number) => fixedId(5, n),
  template: (n: number) => fixedId(6, n),
};

/**
 * A logo value that draws nothing, so the avatar keeps its initials and the
 * browser never asks a company's website for a favicon.
 */
export const NO_LOGO = "data:,";

const DAY_MS = 86_400_000;

const FOLDERS: Folder[] = [
  { id: NETWORK_IDS.folder(1), name: "Startup roles", type: "leads", color: "violet", position: 0 },
  { id: NETWORK_IDS.folder(2), name: "Network", type: "leads", color: "teal", position: 1 },
  { id: NETWORK_IDS.folder(3), name: "Targets", type: "companies", color: "sky", position: 0 },
];

function list(
  n: number,
  name: string,
  type: AudienceList["type"],
  folder: number | null,
  position: number,
): AudienceList {
  return {
    id: NETWORK_IDS.list(n),
    name,
    type,
    folder_id: folder === null ? null : NETWORK_IDS.folder(folder),
    position,
  };
}

const LISTS: AudienceList[] = [
  list(1, "NYC and Philly", "leads", 1, 0),
  list(2, "Recruiters & managers", "leads", 1, 1),
  list(3, "Design & product", "leads", 2, 0),
  list(4, "Warm intros", "leads", null, 0),
  list(5, "Top choices", "companies", 3, 0),
  list(6, "Near campus", "companies", 3, 1),
  list(7, "Watchlist", "companies", null, 0),
];

type LeadSeed = [
  name: string,
  company: string | null,
  jobTitle: string | null,
  location: string | null,
  lists: number[],
  extra?: {
    priority?: LeadPriority;
    noEmail?: boolean;
    noLinkedIn?: boolean;
    bio?: string;
  },
];

const NYC = "New York, NY";

/** Newest first, which is the order the tables show. */
const LEADS: LeadSeed[] = [
  ["Maya Okafor", "Ramp", "University Recruiter", NYC, [1], { priority: "high", bio: "Maya Okafor recruits students for engineering internships and likes hearing about projects that have real users." }],
  ["Adam Whitfield", "Vercel", "Software Engineer", "Boston, MA", [4], { priority: "high", bio: "Adam Whitfield is a software engineer and Lehigh alum who often talks with students about finding a first startup internship." }],
  ["Priya Raman", "Modal", "Software Engineer", NYC, [1, 4], { priority: "medium", bio: "Priya Raman is a software engineer in New York who interned at two startups as a student." }],
  ["Daniel Reyes", "Warp", "Engineering Manager", NYC, [1], { priority: "medium", bio: "Daniel Reyes manages an engineering team and reviews student resumes." }],
  ["Hannah Lindqvist", "Notion", "University Recruiter", "San Francisco, CA", [2], { priority: "high", bio: "Hannah Lindqvist works in university recruiting and reads applications from sophomores and juniors." }],
  ["Marcus Bell", "Gopuff", "Product Manager", "Philadelphia, PA", [1], { priority: "low", bio: "Marcus Bell is a product manager in Philadelphia, about an hour from Lehigh." }],
  ["Sofia Marchetti", "Linear", "Product Designer", "Brooklyn, NY", [3], { bio: "Sofia Marchetti is a product designer who started out as a student intern." }],
  ["Kenji Watanabe", "Supabase", "Engineering Manager", "Seattle, WA", [4], { bio: "Kenji Watanabe manages a remote engineering team and mentors its interns." }],
  ["Leila Haddad", "Ramp", "Engineering Manager", NYC, [2], { priority: "medium", bio: "Leila Haddad manages an engineering team in New York and enjoys working with student interns." }],
  ["Owen Gallagher", "Replit", "Software Engineer", "Austin, TX", [4], { bio: "Owen Gallagher is a software engineer who works remotely from Austin." }],
  ["Amara Diallo", "Ramp", "Product Manager", NYC, [1], { priority: "high", bio: "Amara Diallo is a product manager and Lehigh alum who has offered to refer students with strong projects." }],
  ["Theo Novak", "Hex", "Design Engineer", "Chicago, IL", [3], { priority: "medium", bio: "Theo Novak is a design engineer who both designs screens and builds them." }],
  ["Grace Tran", "Notion", "Software Engineer", "San Francisco, CA", [2], { bio: "Grace Tran is a software engineer and recent Lehigh graduate who ran the same internship search." }],
  ["Rafael Costa", "Warp", "Software Engineer", NYC, [1], { noEmail: true, bio: "Rafael Costa is a software engineer who knows Maya Okafor from college." }],
  ["Nadia Petrova", "Modal", "Product Designer", NYC, [3], { priority: "medium", bio: "Nadia Petrova is a product designer in New York who gives students portfolio feedback." }],
  ["Jonah Feld", "Vercel", "Software Engineer", "Boston, MA", [2, 4], { priority: "high", bio: "Jonah Feld is a software engineer in Boston who likes mentoring underclassmen looking for a first internship." }],
  ["Imani Brooks", "Gopuff", "Operations Manager", "Philadelphia, PA", [4], { bio: "Imani Brooks manages an operations team in Philadelphia." }],
  ["Luca Ferri", "Linear", "Brand Designer", null, [3], { noLinkedIn: true, bio: "Luca Ferri is a brand designer who works on websites and visual identity." }],
  ["Zoe Armstrong", "Replit", "Growth Marketer", NYC, [4], { priority: "low", bio: "Zoe Armstrong works on growth and has run experiments with student interns." }],
  ["Arjun Mehta", "Hex", "Product Manager", "Jersey City, NJ", [4], { bio: "Arjun Mehta is a product manager who moved into product after studying computer science." }],
  ["Clara Jensen", "Notion", "Product Manager", "Denver, CO", [2], { bio: "Clara Jensen is a product manager who advises students on choosing a first internship." }],
  ["Sam Whitaker", null, "Freelance Illustrator", "Portland, OR", [3], { noEmail: true, bio: "Sam Whitaker is a freelance illustrator who has worked with several startups." }],
  ["Elena Vargas", "Supabase", "Developer Advocate", "Los Angeles, CA", [4], { bio: "Elena Vargas is a developer advocate who speaks with student developer groups." }],
  ["Noah Kim", "Gopuff", "Software Engineering Intern", null, [4], { noLinkedIn: true, bio: "Noah Kim is a Lehigh senior from Seymour's dorm who is interning in software engineering." }],
  ["Ruth Abernathy", null, "Career Coach", "Bethlehem, PA", [2], { bio: "Ruth Abernathy is a career coach in Bethlehem who helps college students land their first engineering internships." }],
];

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

type CompanySeed = [
  name: string,
  domain: string,
  location: string | null,
  size: string | null,
  lists: number[],
  tags: number[],
  bio: string,
];

const COMPANIES: CompanySeed[] = [
  ["Ramp", "ramp.com", NYC, "1001-5000", [5, 6], [1, 5], "Ramp makes corporate cards and spend management software, and is based in New York."],
  ["Gopuff", "gopuff.com", "Philadelphia, PA", "1001-5000", [6], [2, 6], "Gopuff is an instant delivery company based in Philadelphia."],
  ["Notion", "notion.com", "San Francisco, CA", "501-1000", [5], [3], "Notion makes a workspace app for notes, documents, and projects."],
  ["Vercel", "vercel.com", "San Francisco, CA", "501-1000", [5], [3, 4], "Vercel builds a platform for deploying web apps and maintains Next.js."],
  ["Linear", "linear.app", "San Francisco, CA", "51-200", [5, 7], [3, 4], "Linear makes issue tracking and planning software for product teams."],
  ["Supabase", "supabase.com", "Remote", "51-200", [7], [3, 4], "Supabase is an open-source backend platform built on Postgres, with a remote team."],
  ["Warp", "warp.dev", NYC, "51-200", [6, 7], [3], "Warp builds a modern terminal for developers."],
  ["Modal", "modal.com", NYC, "51-200", [5, 6], [3, 5], "Modal provides cloud infrastructure for running compute-heavy and AI workloads."],
  ["Replit", "replit.com", "Foster City, CA", "51-200", [7], [2, 3], "Replit is an online platform for writing and deploying software."],
  ["Hex", "hex.tech", "San Francisco, CA", "51-200", [7], [3], "Hex makes a collaborative workspace for data analysis."],
];

/** In the order of `COMPANIES`. */
const INDUSTRIES = [
  "Fintech",
  "Delivery",
  "Productivity software",
  "Developer tools",
  "Developer tools",
  "Developer tools",
  "Developer tools",
  "Cloud infrastructure",
  "Developer tools",
  "Data analytics",
];

const TAGS: Tag[] = [
  { id: NETWORK_IDS.tag(1), name: "Fintech", color: "green" },
  { id: NETWORK_IDS.tag(2), name: "Consumer", color: "orange" },
  { id: NETWORK_IDS.tag(3), name: "Developer tools", color: "sky" },
  { id: NETWORK_IDS.tag(4), name: "Remote friendly", color: "violet" },
  { id: NETWORK_IDS.tag(5), name: "Top choice", color: "teal" },
  { id: NETWORK_IDS.tag(6), name: "Near Lehigh", color: null },
];

export function networkFixtures(now: Date): NetworkData {
  const daysAgo = (days: number) =>
    new Date(now.getTime() - days * DAY_MS).toISOString();

  const leads: DemoLead[] = LEADS.map(
    ([full_name, company, job_title, location, lists, extra = {}], index) => ({
      id: NETWORK_IDS.lead(index + 1),
      full_name,
      email: extra.noEmail ? null : `${slug(full_name).replace(/-/g, ".")}@example.com`,
      linkedin_url: extra.noLinkedIn
        ? null
        : `https://www.linkedin.com/in/demo-fictional-${slug(full_name)}`,
      company,
      job_title,
      location,
      // 555-0100 to 555-0199 are reserved for fiction.
      phone:
        index % 3 === 2
          ? null
          : `(555) 555-01${String(index).padStart(2, "0")}`,
      priority: extra.priority ?? null,
      bio: extra.bio ?? sampleBio(full_name, "person"),
      // The first two were added today, for the Dashboard.
      created_at: daysAgo(Math.max(0, index - 1)),
      list_ids: lists.map(NETWORK_IDS.list).sort(),
    }),
  );

  const companies: CompanyRow[] = COMPANIES.map(
    ([name, domain, location, size, lists, tags, bio], index) => ({
      id: NETWORK_IDS.company(index + 1),
      name,
      website: `https://${domain}/`,
      location,
      industry: INDUSTRIES[index] ?? null,
      size,
      linkedin_url: `https://www.linkedin.com/company/demo-fictional-${slug(name)}`,
      priority: null,
      bio,
      logo_url: NO_LOGO,
      created_at: daysAgo(index + 2),
      tags: tags.map((n) => ({ ...TAGS[n - 1] })),
      list_ids: lists.map(NETWORK_IDS.list).sort(),
    }),
  );

  const templates: DemoTemplate[] = [
    {
      id: NETWORK_IDS.template(1),
      name: "Student intro",
      subject: "CS student interested in {{company|your team}}",
      body: "<p>Hi {{first_name|there}},</p><p>I am a sophomore studying computer science at Lehigh University and looking for a startup internship this summer. I have been following {{company|your work}} and recently built a course scheduling app that about 300 students use.</p><p>Would you have 20 minutes to tell me what your team looks for in an intern?</p>",
      created_at: daysAgo(40),
    },
    {
      id: NETWORK_IDS.template(2),
      name: "Follow-up in thread",
      subject: null,
      body: "<p>Hi {{first_name|there}},</p><p>Following up on my note above. I know things get busy. Even a short reply or a pointer to the right person would help a lot.</p>",
      created_at: daysAgo(38),
    },
    {
      id: NETWORK_IDS.template(3),
      name: "Alumni coffee chat",
      subject: "Lehigh sophomore with a quick question, {{first_name|hello}}",
      body: "<p>Hi {{first_name|there}},</p><p>I found you through the Lehigh alumni network. I am trying to decide which early-stage teams to apply to and would love to hear how you ended up at {{company|your company}}.</p><p>Would a short call work?</p>",
      created_at: daysAgo(20),
    },
  ];

  return {
    folders: FOLDERS.map((folder) => ({ ...folder })),
    lists: LISTS.map((entry) => ({ ...entry })),
    leads,
    companies,
    tags: TAGS.map((tag) => ({ ...tag })),
    logos: { ...DEMO_LOGOS },
    templates,
  };
}
