/**
 * Real companies with fictional people and templates, as kept by Alex, a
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
  ["Maya Okafor", "Ramp", "University Recruiter", NYC, [1], { priority: "high", bio: "Maya Okafor is a university recruiter at Ramp who hires students for engineering internships and likes hearing about projects that already have real users." }],
  ["Adam Whitfield", "Vercel", "Software Engineer", "Boston, MA", [4], { priority: "high", bio: "Adam Whitfield is a software engineer at Vercel and a Lehigh alum who often talks with students about finding their first internship at an early startup." }],
  ["Priya Raman", "Modal", "Software Engineer", NYC, [1, 4], { priority: "medium", bio: "Priya Raman is a software engineer at Modal in New York who interned at two startups as a student and now works on infrastructure used by developers." }],
  ["Daniel Reyes", "Warp", "Engineering Manager", NYC, [1], { priority: "medium", bio: "Daniel Reyes is an engineering manager at Warp in New York who leads a small product team, reviews student resumes, and interviews internship candidates." }],
  ["Hannah Lindqvist", "Notion", "University Recruiter", "San Francisco, CA", [2], { priority: "high", bio: "Hannah Lindqvist works in university recruiting at Notion in San Francisco and reads internship applications from sophomores and juniors every season." }],
  ["Marcus Bell", "Gopuff", "Product Manager", "Philadelphia, PA", [1], { priority: "low", bio: "Marcus Bell is a product manager at Gopuff in Philadelphia, about an hour from Lehigh, who works on the ordering experience used by delivery customers." }],
  ["Sofia Marchetti", "Linear", "Product Designer", "Brooklyn, NY", [3], { bio: "Sofia Marchetti is a product designer at Linear in Brooklyn who started out as a student intern and now designs planning tools used by product teams." }],
  ["Kenji Watanabe", "Supabase", "Engineering Manager", "Seattle, WA", [4], { bio: "Kenji Watanabe is an engineering manager at Supabase who leads a remote engineering team from Seattle and mentors the interns who join it each summer." }],
  ["Leila Haddad", "Ramp", "Engineering Manager", NYC, [2], { priority: "medium", bio: "Leila Haddad is an engineering manager at Ramp who leads a team in New York, runs technical interviews, and enjoys working closely with student interns." }],
  ["Owen Gallagher", "Replit", "Software Engineer", "Austin, TX", [4], { bio: "Owen Gallagher is a software engineer at Replit who works remotely from Austin on the online editor that students and developers use to ship software." }],
  ["Amara Diallo", "Ramp", "Product Manager", NYC, [1], { priority: "high", bio: "Amara Diallo is a product manager at Ramp in New York and a Lehigh alum who has offered to refer students who can show strong projects of their own." }],
  ["Theo Novak", "Hex", "Design Engineer", "Chicago, IL", [3], { priority: "medium", bio: "Theo Novak is a design engineer at Hex in Chicago who both designs screens and builds them, working on the workspace that data teams use for analysis." }],
  ["Grace Tran", "Notion", "Software Engineer", "San Francisco, CA", [2], { bio: "Grace Tran is a software engineer at Notion in San Francisco and a recent Lehigh graduate who ran the same kind of internship search not long ago." }],
  ["Rafael Costa", "Warp", "Software Engineer", NYC, [1], { noEmail: true, bio: "Rafael Costa is a software engineer at Warp in New York who works on the terminal developers use every day and knows Maya Okafor from their college." }],
  ["Nadia Petrova", "Modal", "Product Designer", NYC, [3], { priority: "medium", bio: "Nadia Petrova is a product designer at Modal in New York who works on tools for developers and gives students detailed feedback on their portfolios." }],
  ["Jonah Feld", "Vercel", "Software Engineer", "Boston, MA", [2, 4], { priority: "high", bio: "Jonah Feld is a software engineer at Vercel in Boston who likes mentoring underclassmen who are looking for their first software engineering internship." }],
  ["Imani Brooks", "Gopuff", "Operations Manager", "Philadelphia, PA", [4], { bio: "Imani Brooks is an operations manager at Gopuff in Philadelphia who leads an operations team responsible for keeping local deliveries running on time." }],
  ["Luca Ferri", "Linear", "Brand Designer", null, [3], { noLinkedIn: true, bio: "Luca Ferri is a brand designer at Linear who works on websites and visual identity, shaping how the product planning tool presents itself to new teams." }],
  ["Zoe Armstrong", "Replit", "Growth Marketer", NYC, [4], { priority: "low", bio: "Zoe Armstrong is a growth marketer at Replit in New York who works on bringing in new users and has run several experiments with student interns." }],
  ["Arjun Mehta", "Hex", "Product Manager", "Jersey City, NJ", [4], { bio: "Arjun Mehta is a product manager at Hex, based in Jersey City, who moved into product work after studying computer science and writing software first." }],
  ["Clara Jensen", "Notion", "Product Manager", "Denver, CO", [2], { bio: "Clara Jensen is a product manager at Notion, based in Denver, who works on the shared workspace and advises students on choosing a first internship." }],
  ["Sam Whitaker", null, "Freelance Illustrator", "Portland, OR", [3], { noEmail: true, bio: "Sam Whitaker is a freelance illustrator in Portland who has worked with several startups on product artwork, marketing pages, and their brand characters." }],
  ["Elena Vargas", "Supabase", "Developer Advocate", "Los Angeles, CA", [4], { bio: "Elena Vargas is a developer advocate at Supabase in Los Angeles who writes guides, speaks with student developer groups, and supports campus hackathons." }],
  ["Noah Kim", "Gopuff", "Software Engineering Intern", null, [4], { noLinkedIn: true, bio: "Noah Kim is a Lehigh senior from Alex's dorm who is interning as a software engineer at Gopuff and can describe how the hiring process went this year." }],
  ["Ruth Abernathy", null, "Career Coach", "Bethlehem, PA", [2], { bio: "Ruth Abernathy is a career coach in Bethlehem who helps college students prepare resumes, practice interviews, and land their first engineering internships." }],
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
  ["Ramp", "ramp.com", NYC, "1001-5000", [5, 6], [1, 5], "Ramp makes corporate cards and spend management software from New York, helping finance teams control company spending and close their books with less work."],
  ["Gopuff", "gopuff.com", "Philadelphia, PA", "1001-5000", [6], [2, 6], "Gopuff is an instant delivery company based in Philadelphia that brings snacks, drinks, and household essentials to customers from its own local warehouses."],
  ["Notion", "notion.com", "San Francisco, CA", "501-1000", [5], [3], "Notion makes a workspace app for notes, documents, and projects, which teams and students use to keep their writing, plans, and shared knowledge in one place."],
  ["Vercel", "vercel.com", "San Francisco, CA", "501-1000", [5], [3, 4], "Vercel builds a platform for deploying web apps and maintains Next.js, giving developers previews, hosting, and performance tools for the sites they ship."],
  ["Linear", "linear.app", "San Francisco, CA", "51-200", [5, 7], [3, 4], "Linear makes issue tracking and planning software for product teams, who use it to organize bugs, plan cycles, and follow the progress of larger projects."],
  ["Supabase", "supabase.com", "Remote", "51-200", [7], [3, 4], "Supabase is an open-source backend platform built on Postgres that gives developers a database, sign-in, and file storage, and is run by a remote team."],
  ["Warp", "warp.dev", NYC, "51-200", [6, 7], [3], "Warp builds a modern terminal for developers from New York, adding editing, command search, and shared workflows to the command line they use every day."],
  ["Modal", "modal.com", NYC, "51-200", [5, 6], [3, 5], "Modal provides cloud infrastructure for running compute-heavy and AI workloads, letting developers in New York and elsewhere run code on servers on demand."],
  ["Replit", "replit.com", "Foster City, CA", "51-200", [7], [2, 3], "Replit is an online platform for writing and deploying software, where students and developers build projects in the browser and share them with others."],
  ["Hex", "hex.tech", "San Francisco, CA", "51-200", [7], [3], "Hex makes a collaborative workspace for data analysis, where teams write SQL and Python together, build charts, and share their findings as interactive apps."],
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
      bio: extra.bio ?? null,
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
