/**
 * The demo's People, Companies, and Templates API, answered from the in-tab
 * store, plus the read views the demo pages share with it. Each handler mirrors
 * the route of the same path. Nothing here calls a provider: enrichment returns
 * fixed sample values. Client-safe.
 */

import { z } from "zod";

import { cityOnly } from "@/lib/location/city";
import { autofillBodySchema } from "@/lib/autofill/schema";
import { missingCompanyFields, missingLeadFields } from "@/lib/autofill/prompts";
import {
  companyCreateSchema,
  companyManualSchema,
  companyListQuerySchema,
  companyUpdateSchema,
} from "@/lib/companies/schema";
import { COMPANY_STAGES, CONTACT_STAGES } from "@/lib/progress/stages";
import { progressResponse } from "@/lib/progress/stream";
import { tagNameKey } from "@/lib/companies/tags";
import type { CompanyPage, CompanyRow } from "@/lib/companies/types";
import {
  csvFields,
  CsvParseError,
  MAX_IMPORT_BYTES,
  MAX_IMPORT_ROWS,
  parseCsv,
  type CsvImportError,
} from "@/lib/import/csv";
import { leadAutoCreateSchema } from "@/lib/leads/auto-create";
import type { FoundLead } from "../find-service";
import {
  leadCreateSchema,
  leadManualSchema,
  leadListQuerySchema,
  leadUpdateSchema,
} from "@/lib/leads/schema";
import {
  deriveSendingStatus,
  type EnrollmentRow,
} from "@/lib/leads/status";
import type { LeadPage, LeadRow, SendingStatus } from "@/lib/leads/types";
import { memberOrderSchema } from "@/lib/lists/member-order-schema";
import { moveIdAfter, moveIdBefore } from "@/lib/lists/reorder";
import {
  bulkActionSchema,
  folderCreateSchema,
  folderReorderSchema,
  folderUpdateSchema,
  listCreateSchema,
  listMemberSchema,
  listMoveSchema,
  listQuerySchema,
  listReorderSchema,
  listUpdateSchema,
} from "@/lib/lists/schema";
import {
  COMPANY_SEARCH_COLUMNS,
  LEAD_SEARCH_COLUMNS,
  sanitizeSearchTerm,
} from "@/lib/lists/search";
import { compareByPosition, groupListTree } from "@/lib/lists/tree";
import type { AudienceList, ListTree, ListType } from "@/lib/lists/types";
import { pageRange, totalPages } from "@/lib/pagination";
import {
  fetchDemoSummaries,
  unsummarized,
  withDemoSummaries,
} from "../email-summaries";
import { companyContacts } from "@/lib/profile/contacts";
import { mergeHistory } from "@/lib/profile/history";
import type { CompanyProfile, PersonProfile } from "@/lib/profile/types";
import { tagColorUpdateSchema, tagCreateSchema, tagLinkSchema } from "@/lib/tags/schema";
import { compareTags, type Tag } from "@/lib/tags/types";
import { computeOpenRates } from "@/lib/templates/open-rate";
import { renderTemplate } from "@/lib/templates/render";
import { SAMPLE_LEAD } from "@/lib/templates/sample";
import { findCompanyByName } from "@/lib/companies/for-lead";
import { isCompanyName } from "@/lib/companies/name";
import {
  companyFindSchema,
} from "@/lib/companies/find-schema";
import { logoKey } from "@/lib/companies/logo-key";
import { normalizeCompanyName } from "@/lib/profile/match";
import {
  companyPopupKey,
  historyStamp,
  type PopupData,
} from "@/lib/profile/popup";
import {
  templateCreateSchema,
  templateOrderSchema,
  templatePreviewSchema,
  templateUpdateSchema,
} from "@/lib/templates/schema";
import type { TemplateRow } from "@/lib/templates/types";

import { blankCompany, type DemoCompany } from "../company";
import { NO_LOGO } from "../fixtures/network";
import { sampleBio } from "../fixtures/sample-bio";
import { demoError, demoJson, type DemoRequest, type DemoRoute } from "../router";
import { getDemoState, updateDemoState } from "../store";
import type { DemoLead, DemoState, DemoTemplate } from "../types";

/* Read views */

export function listTreeView(state: DemoState, type: ListType): ListTree {
  const members: { list_ids: string[] }[] =
    type === "leads" ? state.leads : state.companies;
  return groupListTree(
    state.folders.filter((folder) => folder.type === type),
    state.lists
      .filter((list) => list.type === type)
      .map((list) => ({
        ...list,
        member_count: members.filter((row) => row.list_ids.includes(list.id))
          .length,
      })),
  );
}

/** Enrollments are appended as they happen, so the last one is the latest. */
export function sendingStatus(state: DemoState, leadId: string): SendingStatus {
  const latest = state.enrollments.findLast((row) => row.lead_id === leadId);
  return deriveSendingStatus(
    latest === undefined
      ? null
      : ({ id: latest.id, status: latest.status, created_at: "" } satisfies EnrollmentRow),
  );
}

export function leadView(state: DemoState, lead: DemoLead): LeadRow {
  return { ...lead, sending_status: sendingStatus(state, lead.id) };
}

function matches<T>(
  row: T,
  columns: readonly (keyof T)[],
  q: string | null | undefined,
): boolean {
  const term = sanitizeSearchTerm(q ?? "")?.toLowerCase();
  if (term === undefined) return true;
  return columns.some((column) =>
    String(row[column] ?? "").toLowerCase().includes(term),
  );
}

export interface PageQuery {
  listId: string;
  q?: string | null;
  page: number;
  pageSize: number;
}

function slicePage<T>(rows: T[], { page, pageSize }: PageQuery) {
  const { from, to } = pageRange(page, pageSize);
  return {
    rows: rows.slice(from, to + 1),
    meta: {
      page,
      page_size: pageSize,
      total: rows.length,
      total_pages: totalPages(rows.length, pageSize),
    },
  };
}

export function leadPageView(state: DemoState, query: PageQuery): LeadPage {
  const { rows, meta } = slicePage(
    state.leads.filter(
      (lead) =>
        lead.list_ids.includes(query.listId) &&
        matches(lead, LEAD_SEARCH_COLUMNS, query.q),
    ),
    query,
  );
  return {
    leads: rows.map((lead) => leadView(state, lead)),
    companies: state.companies,
    logos: state.logos,
    ...meta,
  };
}

export function companyPageView(
  state: DemoState,
  query: PageQuery,
): CompanyPage {
  const { rows, meta } = slicePage(
    state.companies.filter(
      (company) =>
        company.list_ids.includes(query.listId) &&
        matches(company, COMPANY_SEARCH_COLUMNS, query.q),
    ),
    query,
  );
  return { companies: rows, logos: state.logos, ...meta };
}

export function tagsView(state: DemoState): Tag[] {
  return [...state.tags].sort(compareTags);
}

/** Templates in page order, with open rates from the simulated sends. */
export function templatesView(state: DemoState): TemplateRow[] {
  const sent: { id: string; template_id: string }[] = [];
  for (const message of state.messages) {
    if (message.status !== "sent") continue;
    const step = state.steps.find(
      (row) =>
        row.sequence_id === message.sequence_id &&
        row.position === message.step_position,
    );
    if (step?.template_id) {
      sent.push({ id: message.id, template_id: step.template_id });
    }
  }
  const opened = new Set(
    state.events
      .filter((event) => event.type === "open")
      .map((event) => event.message_id),
  );
  const rates = computeOpenRates(
    state.templates.map((template) => template.id),
    sent,
    opened,
  );
  return state.templates.map((template) => ({
    ...template,
    open_rate: rates.get(template.id) ?? { sent: 0, opened: 0, rate: null },
  }));
}

/* Request helpers */

const uuid = z.uuid();

function newId(): string {
  return globalThis.crypto.randomUUID();
}

function noContent(): Response {
  return new Response(null, { status: 204 });
}

/** Same shape as `fieldErrors` in `lib/api/responses.ts`. */
function invalid(error: z.ZodError): Response {
  const field_errors: Record<string, string> = {};
  for (const [key, messages] of Object.entries(error.flatten().fieldErrors)) {
    const first = (messages as string[] | undefined)?.[0];
    if (first !== undefined) field_errors[key] = first;
  }
  return demoError("invalid_request", 400, { field_errors });
}

/** Parses the body and hands the value on, or answers 400. */
function withBody<T, R extends Response | Promise<Response>>(
  schema: z.ZodType<T>,
  request: DemoRequest,
  run: (value: T) => R,
): R | Response {
  const parsed = schema.safeParse(request.body);
  return parsed.success ? run(parsed.data) : invalid(parsed.error);
}

/** The route's `:id`, or a 404 with `code` when it is not a UUID. */
function withId<R extends Response | Promise<Response>>(
  request: DemoRequest,
  code: string,
  run: (id: string) => R,
): R | Response {
  const { id } = request.params;
  return uuid.safeParse(id).success ? run(id) : demoError(code, 404);
}

function findList(state: DemoState, id: string): AudienceList | undefined {
  return state.lists.find((list) => list.id === id);
}

function allListsOfType(
  state: DemoState,
  ids: readonly string[],
  type: ListType,
): boolean {
  return ids.every((id) => findList(state, id)?.type === type);
}

function sameSet(a: readonly string[], b: readonly string[]): boolean {
  const set = new Set(b);
  return a.length === b.length && a.every((id) => set.has(id));
}

/** Writes positions 0..n-1 in the order of `ids`. */
function position(
  rows: { id: string; position: number | null }[],
  ids: readonly string[],
): void {
  for (const row of rows) {
    const index = ids.indexOf(row.id);
    if (index !== -1) row.position = index;
  }
}

/** The ids filed in one container, in sidebar order. */
function containerIds(
  state: DemoState,
  type: ListType,
  folderId: string | null,
): string[] {
  return state.lists
    .filter((list) => list.type === type && list.folder_id === folderId)
    .sort(compareByPosition)
    .map((list) => list.id);
}

function moveList(
  state: DemoState,
  list: AudienceList,
  folderId: string | null,
  ids: readonly string[],
): void {
  const source = list.folder_id;
  list.folder_id = folderId;
  position(state.lists, ids);
  if (source !== folderId) {
    position(state.lists, containerIds(state, list.type, source));
  }
}

function folderMatches(
  state: DemoState,
  folderId: string | null,
  type: ListType,
): boolean {
  return (
    folderId === null ||
    state.folders.some(
      (folder) => folder.id === folderId && folder.type === type,
    )
  );
}

/* Sample values: what stands in for every enrichment provider. */

const SAMPLE_COMPANY = "Sample Company";
const SAMPLE_JOB_TITLE = "Operations Lead (sample)";
const SAMPLE_LOCATION = "Boston, MA (sample)";
const SAMPLE_SIZE = "11-50";
const SAMPLE_INDUSTRY = "Software (sample)";

function slug(value: string): string {
  return (
    value
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "sample"
  );
}

function sampleEmail(name: string, domain?: string): string {
  const local = slug(name).replace(/-/g, ".");
  const host =
    domain === undefined
      ? "example.com"
      : `${slug(domain.split(".")[0])}.example.com`;
  return `${local}@${host}`;
}

function sampleLinkedIn(name: string): string {
  return `https://www.linkedin.com/in/sample-fictional-${slug(name)}`;
}

function sampleCompanyLinkedIn(name: string): string {
  return `https://www.linkedin.com/company/sample-fictional-${slug(name)}`;
}

/* Leads */

function emailTaken(state: DemoState, email: string, except?: string): boolean {
  return state.leads.some((lead) => lead.email === email && lead.id !== except);
}

const DUPLICATE_EMAIL = () =>
  demoError("duplicate_email", 409, {
    message: "A lead with this email already exists.",
  });

/**
 * Production's delete rule: refused once a sequence that is still running has
 * emailed the lead; otherwise the uncontacted enrollments go with it, and
 * completed sequences keep their history.
 */
function deleteLead(state: DemoState, id: string): "ok" | "missing" | "blocked" {
  if (!state.leads.some((lead) => lead.id === id)) return "missing";

  const running = new Set(
    state.sequences.filter((s) => s.status !== "completed").map((s) => s.id),
  );
  const held = state.enrollments.filter(
    (row) => row.lead_id === id && running.has(row.sequence_id),
  );
  const heldIds = new Set(held.map((row) => row.id));
  const contacted = state.messages.some(
    (message) =>
      heldIds.has(message.enrollment_id) &&
      (message.status === "sent" || message.status === "sending"),
  );
  if (contacted) return "blocked";

  state.enrollments = state.enrollments.filter((row) => !heldIds.has(row.id));
  state.messages = state.messages.filter(
    (row) => !heldIds.has(row.enrollment_id),
  );
  state.events = state.events.filter((row) => !heldIds.has(row.enrollment_id));
  for (const row of state.enrollments) {
    if (row.lead_id === id) row.lead_id = null;
  }
  for (const sequence of state.sequences) {
    if (sequence.status === "completed") continue;
    sequence.audience_lead_ids = sequence.audience_lead_ids.filter(
      (leadId) => leadId !== id,
    );
    if (
      sequence.status === "active" &&
      held.some((row) => row.sequence_id === sequence.id) &&
      !state.enrollments.some(
        (row) => row.sequence_id === sequence.id && row.status === "active",
      )
    ) {
      sequence.status = "completed";
      sequence.paused_at = null;
    }
  }
  state.overrides = state.overrides.filter(
    (row) => row.lead_id !== id || !running.has(row.sequence_id),
  );
  state.leads = state.leads.filter((lead) => lead.id !== id);
  return "ok";
}

function setMemberLists(
  rows: { id: string; list_ids: string[] }[],
  ids: readonly string[],
  add: readonly string[],
  remove: readonly string[],
): void {
  for (const row of rows) {
    if (!ids.includes(row.id)) continue;
    row.list_ids = [...new Set([...row.list_ids, ...add])]
      .filter((listId) => !remove.includes(listId))
      .sort();
  }
}

function getLeads(request: DemoRequest): Response {
  const search = request.url.searchParams;
  const listId = search.get("list_id");
  if (listId === null || listId.trim() === "") {
    return demoError("list_id_required", 400);
  }
  const parsed = leadListQuerySchema.safeParse({
    list_id: listId,
    q: search.get("q") ?? undefined,
    page: search.get("page") ?? undefined,
    page_size: search.get("page_size") ?? undefined,
  });
  if (!parsed.success) return invalid(parsed.error);

  const state = getDemoState();
  const list = findList(state, parsed.data.list_id);
  if (list === undefined) return demoError("list_not_found", 404);
  if (list.type !== "leads") return demoError("wrong_list_type", 400);

  return demoJson(
    leadPageView(state, {
      listId: list.id,
      q: parsed.data.q,
      page: parsed.data.page,
      pageSize: parsed.data.page_size,
    }),
  );
}

/**
 * Gives a company a person names its own record, on no list, so its popup is
 * filled and Companies does not show it. `looked` is what a search found; an
 * imported row, which searches nothing, gets sample values.
 */
/** A record with a blank is looked up again when someone new names it. */
function isComplete(company: CompanyRow): boolean {
  return Boolean(
    company.website &&
      company.location &&
      company.industry &&
      company.size &&
      company.linkedin_url,
  );
}

/** Writes what a new lookup found into the blanks only. */
function fillCompany(
  draft: DemoState,
  held: CompanyRow,
  looked: DemoCompany,
  bio: string | null,
): void {
  const row = draft.companies.find((company) => company.id === held.id);
  if (row === undefined) return;
  row.website ??= looked.website;
  row.location ??= looked.location;
  row.industry ??= looked.industry;
  row.size ??= looked.size;
  row.linkedin_url ??= looked.linkedin_url;
  row.bio ??= bio;
  if (looked.logo.src) draft.logos[logoKey(row.name)] = looked.logo;
}

function ensureCompany(
  draft: DemoState,
  name: string | null | undefined,
  looked?: DemoCompany | null,
  bio: string | null = null,
): void {
  const wanted = name?.trim();
  if (!wanted || normalizeCompanyName(wanted) === "") return;
  const held = findCompanyByName(draft.companies, wanted);
  if (held !== null) {
    if (looked) fillCompany(draft, held, looked, bio);
    return;
  }

  if (looked) draft.logos[logoKey(wanted)] = looked.logo;
  draft.companies.push({
    id: newId(),
    name: wanted,
    priority: null,
    ...(looked
      ? {
          website: looked.website,
          location: looked.location,
          industry: looked.industry,
          size: looked.size,
          linkedin_url: looked.linkedin_url,
          bio,
        }
      : {
          website: `https://${slug(wanted) || "company"}.example.com/`,
          location: SAMPLE_LOCATION,
          industry: SAMPLE_INDUSTRY,
          size: SAMPLE_SIZE,
          linkedin_url: sampleCompanyLinkedIn(wanted),
          bio: sampleBio(wanted, "company"),
        }),
    logo_url: NO_LOGO,
    created_at: new Date().toISOString(),
    tags: [],
    list_ids: [],
  });
}

/**
 * Looks a company up on the server before the person naming it is saved, as the
 * app does. Null when there is nothing to build: no company, or one already
 * here. A refused or failed lookup still names it, with nothing made up.
 */
async function lookUpCompany(
  { serverFetch, signal }: DemoRequest,
  input: {
    name: string | null;
    email?: string | null;
    job_title?: string | null;
    location?: string | null;
    /** A company typed by hand: only its logo is looked for. */
    logoOnly?: boolean;
    /** The website given is this company's own, so it needs no confirming. */
    ownWebsite?: boolean;
    website?: string | null;
  },
): Promise<DemoCompany | null> {
  const name = input.name?.trim() || null;
  const email = input.email ?? null;
  const state = getDemoState();
  if (name === null && email === null) return null;
  const held =
    name === null ? null : findCompanyByName(state.companies, name);
  if (!input.logoOnly && held !== null && isComplete(held)) {
    return null;
  }

  try {
    const response = await serverFetch("/api/demo/company", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name,
        email,
        job_title: input.job_title ?? null,
        location: input.location ?? null,
        logo_only: input.logoOnly ?? false,
        own_website: input.ownWebsite ?? false,
        website: input.website ?? null,
              }),
      signal,
    });
    if (response.ok) return (await response.json()) as DemoCompany;
  } catch {
    // The person is saved whatever happens here.
  }
  return name === null ? null : blankCompany(name);
}

/** One real search on the server, within the demo's limits. */
function findOnServer(
  { serverFetch, signal }: DemoRequest,
  body: unknown,
): Promise<Response> {
  return serverFetch("/api/demo/find", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
}

/** Takes the unlisted record of this name out, for an add to list it. */
/** The company's real website domain, when the tab holds one. */
function domainOf(website: string | null | undefined): string | null {
  if (!website) return null;
  try {
    const host = new URL(
      website.includes("://") ? website : `https://${website}`,
    ).hostname.replace(/^www\./, "");
    return host.endsWith("example.com") ? null : host;
  } catch {
    return null;
  }
}

/** A researched bio, and a stated address; blanks when refused or failed. */
async function lookUpBio(
  { serverFetch, signal }: DemoRequest,
  input: {
    kind: "person" | "company";
    name: string;
    company?: string | null;
    domain: string | null;
    findEmail?: boolean;
  },
): Promise<{
  bio: string | null;
  email: string | null;
  /** The server's refusal, when it gave one. */
  refused?: Response;
}> {
  try {
    const response = await serverFetch("/api/demo/bio", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        kind: input.kind,
        name: input.name,
        company: input.company ?? null,
        domain: input.domain,
        find_email: input.findEmail ?? false,
      }),
      signal,
    });
    if (response.ok) {
      const body = (await response.json()) as Record<string, unknown>;
      return {
        bio: typeof body.bio === "string" ? body.bio : null,
        email: typeof body.email === "string" ? body.email : null,
      };
    }
    return { bio: null, email: null, refused: response };
  } catch {
    // Saved without them.
  }
  return { bio: null, email: null };
}

/**
 * The company a new contact names, built with its bio, and the domain its
 * people share. A company already here is left as it is.
 */
async function buildCompany(
  request: DemoRequest,
  input: Parameters<typeof lookUpCompany>[1],
): Promise<{
  looked: DemoCompany | null;
  bio: string | null;
  domain: string | null;
}> {
  const looked = await lookUpCompany(request, input);
  const name = looked?.name ?? input.name?.trim() ?? "";
  const saved =
    name === "" ? null : findCompanyByName(getDemoState().companies, name);
  const domain = domainOf(looked?.website ?? saved?.website);
  const bio =
    looked?.name && isCompanyName(looked.name)
      ? (
          await lookUpBio(request, {
            kind: "company",
            name: looked.name,
            domain,
          })
        ).bio
      : null;
  return { looked, bio, domain };
}

/** Each is a paid request, so one import asks about this many at most. */
const MAX_IMPORT_CITIES = 25;

/**
 * A typed city on its own is completed on the server, as the app does. Kept as
 * typed when the server refuses or fails.
 */
async function completeCity(
  { serverFetch, signal }: DemoRequest,
  location: string | null | undefined,
  context: string | null | undefined,
): Promise<string | null> {
  const typed = location ?? null;
  if (typed === null || cityOnly(typed) === null) return typed;
  try {
    const response = await serverFetch("/api/demo/location", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        location: typed,
        context: context?.slice(0, 200) ?? null,
      }),
      signal,
    });
    if (response.ok) {
      const body = (await response.json()) as { location?: unknown };
      if (typeof body.location === "string") return body.location;
    }
  } catch {
    // Saved as typed.
  }
  return typed;
}

function takeUnlisted(draft: DemoState, name: string): CompanyRow | null {
  const found = findCompanyByName(
    draft.companies.filter((row) => row.list_ids.length === 0),
    name,
  );
  if (found !== null) {
    draft.companies = draft.companies.filter((row) => row.id !== found.id);
  }
  return found;
}

async function fillTypedContact(
  request: DemoRequest,
  lead: DemoLead,
  domain: string | null | undefined,
): Promise<void> {
  const company = await buildCompany(request, {
    name: lead.company,
    website: domain ?? null,
    ownWebsite: false,
    job_title: lead.job_title,
    location: lead.location,
  });
  const person = await lookUpBio(request, {
    kind: "person",
    name: lead.full_name,
    company: lead.company,
    domain: domain ?? company.domain,
  });
  updateDemoState((draft) => {
    const row = draft.leads.find((other) => other.id === lead.id);
    // Deleted while it was being written: nothing to fill.
    if (row === undefined) return demoJson({});
    row.bio ??= person.bio;
    ensureCompany(draft, row.company, company.looked, company.bio);
    return demoJson({});
  });
}

async function addLead(request: DemoRequest): Promise<Response> {
  const input = leadAutoCreateSchema.safeParse(request.body);
  if (!input.success) return invalid(input.error);
  const { full_name, domain, linkedin_url, list_ids, ...typed } = input.data;
  if (!allListsOfType(getDemoState(), list_ids, "leads")) {
    return demoError("invalid_list", 400);
  }
  if (typed.email && emailTaken(getDemoState(), typed.email)) {
    return DUPLICATE_EMAIL();
  }

  // Everything typed: save and answer now, as the app does. The bio and the
  // company follow.
  if (
    linkedin_url &&
    typed.email &&
    typed.company &&
    typed.job_title &&
    typed.location
  ) {
    const location = await completeCity(request, typed.location, typed.company);
    const lead: DemoLead = {
      id: newId(),
      full_name,
      email: typed.email,
      linkedin_url,
      company: typed.company,
      job_title: typed.job_title,
      location,
      phone: typed.phone ?? null,
      priority: typed.priority ?? null,
      bio: null,
      created_at: new Date().toISOString(),
      list_ids: [...list_ids].sort(),
    };
    const saved = updateDemoState((draft) => {
      draft.leads.unshift(lead);
      return demoJson({ lead: leadView(draft, lead) }, 201);
    });
    void fillTypedContact({ ...request, signal: undefined }, lead, domain);
    return saved;
  }

  request.report?.(CONTACT_STAGES.search);
  const response = await findOnServer(request, {
    full_name,
    identifier: domain ?? linkedin_url!,
    ...(domain && linkedin_url ? { profile_url: linkedin_url } : {}),
  });
  if (!response.ok) return response;
  const researched = (await response.json()) as FoundLead;
  // What was typed is kept; only the blanks take what was found.
  const found: FoundLead = {
    ...researched,
    email: typed.email || researched.email,
    company: typed.company || researched.company,
    job_title: typed.job_title || researched.job_title,
    location: typed.location
      ? await completeCity(
          request,
          typed.location,
          typed.company || researched.company,
        )
      : researched.location,
    // A found mail domain belongs to the found employer, not a typed one.
    company_domain:
      typed.company &&
      normalizeCompanyName(typed.company) !==
        normalizeCompanyName(researched.company ?? "")
        ? null
        : researched.company_domain,
  };

  const identified = domain;
  const lookUpPerson = (domain: string | null) =>
    lookUpBio(request, {
      kind: "person",
      name: full_name,
      company: found.company,
      domain,
      findEmail: !found.email,
    });
  // For a profile, the employer's LinkedIn page says where its mail goes.
  const stated = found.company_domain ?? null;
  const known = identified ?? stated;
  // With the domain known, the email need not wait for the company.
  const early = known === null ? null : lookUpPerson(known);
  const held =
    found.company === null
      ? null
      : findCompanyByName(getDemoState().companies, found.company);
  const unheld = stated !== null && (held === null || !isComplete(held));
  request.report?.(CONTACT_STAGES.company);
  const company = await buildCompany(request, {
    name: found.company,
    website: unheld ? `https://${stated}` : identified,
    ownWebsite: unheld,
    job_title: found.job_title,
    location: found.location,
  });
  request.report?.(CONTACT_STAGES.finish);
  let person = await (early ?? lookUpPerson(company.domain));
  if (
    early !== null &&
    !found.email &&
    !person.email &&
    company.domain !== null &&
    company.domain !== known
  ) {
    const other = await lookUpPerson(company.domain);
    person = { ...person, email: other.email };
  }

  const address = found.email ?? person.email;
  const lead: DemoLead = {
    id: newId(),
    full_name,
    // The finder's or the web's address, and never one another contact holds.
    email:
      address && !emailTaken(getDemoState(), address) ? address : null,
    linkedin_url: found.linkedin_url,
    company: found.company,
    job_title: found.job_title,
    location: found.location,
    phone: typed.phone ?? null,
    priority: typed.priority ?? null,
    bio: person.bio,
    created_at: new Date().toISOString(),
    list_ids: [...list_ids].sort(),
  };

  // Cancelled or out of time: nothing is added.
  if (request.signal?.aborted) return demoError("find_timed_out", 408);

  return updateDemoState((draft) => {
    draft.leads.unshift(lead);
    ensureCompany(draft, lead.company, company.looked, company.bio);
    return demoJson({ lead: leadView(draft, lead) }, 201);
  });
}

function patchLead(request: DemoRequest): Response | Promise<Response> {
  return withId(request, "lead_not_found", (id) =>
    withBody(leadUpdateSchema, request, async (input) => {
      const state = getDemoState();
      if (
        input.list_ids !== undefined &&
        !allListsOfType(state, input.list_ids, "leads")
      ) {
        return demoError("invalid_list", 400);
      }
      if (!state.leads.some((lead) => lead.id === id)) {
        return demoError("lead_not_found", 404);
      }
      if (input.email && emailTaken(state, input.email, id)) {
        return DUPLICATE_EMAIL();
      }

      const current = state.leads.find((row) => row.id === id)!;
      const company =
        input.company && input.company !== current.company
          ? await lookUpCompany(request, { ...current, name: input.company })
          : null;
      if (input.location !== undefined) {
        input.location = await completeCity(
          request,
          input.location,
          input.company ?? current.company,
        );
      }

      return updateDemoState((draft) => {
        // It can be deleted while its new company is looked up.
        const lead = draft.leads.find((row) => row.id === id);
        if (lead === undefined) return demoError("lead_not_found", 404);
        const patch = Object.fromEntries(
          Object.entries(input).filter(([, value]) => value !== undefined),
        );
        Object.assign(lead, patch);
        if (input.company !== undefined) {
          ensureCompany(draft, lead.company, company);
        }
        if (input.list_ids !== undefined) {
          lead.list_ids = [...input.list_ids].sort();
        }
        return demoJson({ lead: leadView(draft, lead) });
      });
    }),
  );
}

function removeLead(request: DemoRequest): Response {
  return withId(request, "lead_not_found", (id) => {
    const outcome = updateDemoState((draft) => deleteLead(draft, id));
    if (outcome === "missing") return demoError("lead_not_found", 404);
    if (outcome === "blocked") {
      return demoError("lead_in_enrollments", 409, {
        message:
          "This lead has already been emailed in a signal that is still running and cannot be deleted.",
      });
    }
    return noContent();
  });
}

function bulkLeads(request: DemoRequest): Response {
  return withBody(bulkActionSchema, request, (input) => {
    if (input.action === "delete") {
      return updateDemoState((draft) => {
        const result = { deleted: 0, blocked: 0, failed: 0 };
        for (const id of input.ids) {
          const outcome = deleteLead(draft, id);
          if (outcome === "ok") result.deleted += 1;
          if (outcome === "blocked") result.blocked += 1;
        }
        return demoJson(result);
      });
    }
    return bulkSetLists("leads", input);
  });
}

function bulkSetLists(
  type: ListType,
  input: { ids: string[]; add_list_ids: string[]; remove_list_ids: string[] },
): Response {
  const state = getDemoState();
  if (
    !allListsOfType(
      state,
      [...input.add_list_ids, ...input.remove_list_ids],
      type,
    )
  ) {
    return demoError("invalid_list", 400);
  }
  return updateDemoState((draft) => {
    const rows = type === "leads" ? draft.leads : draft.companies;
    if (!input.ids.every((id) => rows.some((row) => row.id === id))) {
      return demoError("member_not_found", 404);
    }
    setMemberLists(rows, input.ids, input.add_list_ids, input.remove_list_ids);
    return demoJson({ ok: true });
  });
}

function bio(
  kind: "person" | "company",
  request: DemoRequest,
): Response | Promise<Response> {
  const notFound = kind === "person" ? "lead_not_found" : "company_not_found";
  return withId(request, notFound, async (id) => {
    const state = getDemoState();
    const lead = state.leads.find((row) => row.id === id);
    const company = state.companies.find((row) => row.id === id);
    const record = kind === "person" ? lead : company;
    if (record === undefined) return demoError(notFound, 404);

    let text = record.bio?.trim() || null;
    if (text === null) {
      const employer = kind === "person" ? lead?.company : null;
      const saved = employer
        ? findCompanyByName(state.companies, employer)
        : company;
      const written = await lookUpBio(request, {
        kind,
        name: kind === "person" ? lead!.full_name : company!.name,
        company: employer,
        domain: domainOf(saved?.website),
      });
      // A used-up limit is said, not shown as "nothing found".
      if (written.refused !== undefined) return written.refused;
      text = written.bio;
    }
    if (text === null) {
      return demoJson({ bio: null, sources: [], reason: "empty_results" });
    }
    return updateDemoState((draft) => {
      const row =
        kind === "person"
          ? draft.leads.find((entry) => entry.id === id)
          : draft.companies.find((entry) => entry.id === id);
      if (row !== undefined) row.bio = text;
      return demoJson({ bio: text, sources: [], reason: null });
    });
  });
}

/* Profiles */

/** The simulated sends and thread messages of these people. */
function demoHistory(
  state: DemoState,
  people: readonly { id: string; full_name: string }[],
) {
  const names = new Map(people.map((row) => [row.id, row.full_name]));
  const enrollments = new Map(state.enrollments.map((row) => [row.id, row]));
  const sequences = new Map(state.sequences.map((row) => [row.id, row.name]));

  const sent = state.messages.flatMap((message) => {
    const leadId = enrollments.get(message.enrollment_id)?.lead_id;
    const name = leadId ? names.get(leadId) : undefined;
    if (!leadId || name === undefined) return [];
    if (message.status !== "sent" || message.sent_at === null) return [];
    return [
      {
        id: message.id,
        contact_id: leadId,
        contact_name: name,
        sequence_name: sequences.get(message.sequence_id) ?? null,
        thread_id: message.thread_id,
        // A simulated thread message shares its send's id.
        gmail_message_id: message.id,
        rfc822_message_id: null,
        subject: message.subject,
        text: message.text,
        at: message.sent_at,
      },
    ];
  });

  const sentIds = new Set(sent.map((row) => row.id));
  const threadIds = new Set(sent.map((row) => row.thread_id));
  const emails = state.threads
    .filter((thread) => threadIds.has(thread.threadId))
    .flatMap((thread) =>
      thread.messages.map((message) => ({
        id: message.id,
        thread_id: thread.threadId,
        rfc822_message_id: null,
        subject: message.subject,
        text: message.text ?? "",
        at: message.date,
        own: message.isOwn,
        machine: false,
      })),
    );
  // The owner's own messages that are not sends are Inbox answers.
  const answers = emails
    .filter((email) => email.own && !sentIds.has(email.id))
    .map((email) => ({ ...email, gmail_message_id: email.id }));

  return {
    history: withDemoSummaries(mergeHistory(sent, answers, emails)),
    history_partial: false,
  };
}

function profileBase(
  state: DemoState,
  listIds: readonly string[],
): Omit<CompanyProfile, "contacts"> {
  const lists = state.lists
    .filter((list) => listIds.includes(list.id))
    .sort((a, b) => a.name.localeCompare(b.name));
  return {
    list_ids: lists.map((list) => list.id),
    list_names: lists.map((list) => list.name),
    bio_sources: [],
    bio_generated_at: null,
    time_zone: state.settings.timezone,
  };
}

/** The first of a person's lists by name, as in `profileBase`. */
function firstListId(state: DemoState, listIds: readonly string[]): string | null {
  const lists = state.lists.filter((list) => listIds.includes(list.id));
  lists.sort((a, b) => a.name.localeCompare(b.name));
  return lists[0]?.id ?? null;
}

function getOneLead(request: DemoRequest): Response {
  return withId(request, "lead_not_found", (id) => {
    const state = getDemoState();
    const lead = state.leads.find((row) => row.id === id);
    if (lead === undefined) return demoError("lead_not_found", 404);
    return demoJson({ lead: leadView(state, lead) });
  });
}

/** The page's popup data, all of it already in the browser. */
export function popupView(
  state: DemoState,
  leads: readonly LeadRow[],
  companies: readonly CompanyRow[],
): PopupData {
  const popups: PopupData = {
    people: {},
    leads: {},
    companies: {},
    pending: [],
  };
  const ids = new Set(leads.map((lead) => lead.id));
  for (const company of companies) {
    const contacts = companyContacts(company.name, state.leads);
    popups.companies[companyPopupKey(company)] = {
      ...profileBase(state, company.list_ids),
      contacts,
    };
    for (const contact of contacts) ids.add(contact.id);
  }
  for (const lead of state.leads) {
    if (!ids.has(lead.id)) continue;
    popups.leads[lead.id] = leadView(state, lead);
    const mail = demoHistory(state, [lead]);
    popups.people[lead.id] = {
      ...profileBase(state, lead.list_ids),
      first_list_id: firstListId(state, lead.list_ids),
      ...mail,
    };
    // Read again in the background, which summarizes what a visitor wrote.
    if (unsummarized(mail.history).length > 0) {
      popups.pending.push({
        id: lead.id,
        stamp: historyStamp(mail.history, []),
      });
    }
  }
  return popups;
}

function unsavedCompanyProfile(request: DemoRequest): Response {
  const name = request.url.searchParams.get("name")?.trim() ?? "";
  if (name === "") return demoError("invalid_request", 400);

  const state = getDemoState();
  const profile: CompanyProfile = {
    ...profileBase(state, []),
    contacts: companyContacts(name, state.leads),
  };
  return demoJson({ profile });
}

function personProfile(request: DemoRequest): Response | Promise<Response> {
  return withId(request, "lead_not_found", async (id) => {
    const state = getDemoState();
    const lead = state.leads.find((row) => row.id === id);
    if (lead === undefined) return demoError("lead_not_found", 404);

    await fetchDemoSummaries(
      demoHistory(state, [lead]).history,
      request.serverFetch,
    );
    const profile: PersonProfile = {
      ...profileBase(state, lead.list_ids),
      first_list_id: firstListId(state, lead.list_ids),
      ...demoHistory(state, [lead]),
    };
    return demoJson({ profile });
  });
}

function companyProfile(request: DemoRequest): Response {
  return withId(request, "company_not_found", (id) => {
    const state = getDemoState();
    const company = state.companies.find((row) => row.id === id);
    if (company === undefined) return demoError("company_not_found", 404);

    const profile: CompanyProfile = {
      ...profileBase(state, company.list_ids),
      contacts: companyContacts(company.name, state.leads),
    };
    return demoJson({ profile });
  });
}

/* Companies */

function getCompanies(request: DemoRequest): Response {
  const search = request.url.searchParams;
  const parsed = companyListQuerySchema.safeParse({
    list_id: search.get("list_id") ?? undefined,
    q: search.get("q") ?? undefined,
    page: search.get("page") ?? undefined,
    page_size: search.get("page_size") ?? undefined,
  });
  if (!parsed.success) return invalid(parsed.error);

  const state = getDemoState();
  const list = findList(state, parsed.data.list_id);
  if (list === undefined) return demoError("list_not_found", 404);
  if (list.type !== "companies") return demoError("invalid_list", 400);

  return demoJson(
    companyPageView(state, {
      listId: list.id,
      q: parsed.data.q,
      page: parsed.data.page,
      pageSize: parsed.data.page_size,
    }),
  );
}

/** Add contact: saves what was typed; only the bios and logo are found. */
function addContact(request: DemoRequest): Response | Promise<Response> {
  return withBody(leadManualSchema, request, async (input) => {
    const state = getDemoState();
    if (!allListsOfType(state, input.list_ids, "leads")) {
      return demoError("invalid_list", 400);
    }
    if (input.email && emailTaken(state, input.email)) return DUPLICATE_EMAIL();

    const held = findCompanyByName(state.companies, input.company);
    const named = isCompanyName(input.company);
    // Only the logo: no column of the company is researched.
    const looked =
      named && held === null
        ? await lookUpCompany(request, {
            name: input.company,
            logoOnly: true,
          })
        : null;
    const domain = domainOf(held?.website);
    const companyBio =
      named && !held?.bio
        ? (
            await lookUpBio(request, {
              kind: "company",
              name: input.company,
              domain,
            })
          ).bio
        : null;
    const person = await lookUpBio(request, {
      kind: "person",
      name: input.full_name,
      company: input.company,
      domain,
    });

    const location = await completeCity(request, input.location, input.company);

    return updateDemoState((draft) => {
      const lead: DemoLead = {
        ...input,
        location,
        list_ids: [...input.list_ids].sort(),
        id: newId(),
        bio: person.bio,
        created_at: new Date().toISOString(),
      };
      draft.leads.unshift(lead);
      const saved = findCompanyByName(draft.companies, input.company);
      if (saved !== null) saved.bio ??= companyBio;
      else if (looked !== null) {
        ensureCompany(draft, input.company, looked, companyBio);
      }
      return demoJson({ lead: leadView(draft, lead) }, 201);
    });
  });
}

/** Streams a find's steps to a dialog that asked for them. */
function tracked(handle: (request: DemoRequest) => Promise<Response>) {
  return (request: DemoRequest) =>
    request.wantsProgress
      ? progressResponse((report) => handle({ ...request, report }))
      : handle(request);
}

async function fillTypedCompany(
  request: DemoRequest,
  { id, name, website }: { id: string; name: string; website: string },
): Promise<void> {
  const [looked, written] = await Promise.all([
    lookUpCompany(request, {
      name,
      website,
      ownWebsite: true,
      logoOnly: true,
    }),
    lookUpBio(request, {
      kind: "company",
      name,
      domain: domainOf(website),
    }),
  ]);
  updateDemoState((draft) => {
    const row = draft.companies.find((company) => company.id === id);
    if (row === undefined) return demoJson({});
    if (looked?.logo.src) draft.logos[logoKey(name)] = looked.logo;
    row.bio ??= written.bio;
    return demoJson({});
  });
}

/** Add company: the server researches the blanks, and the tab keeps the result. */
async function findCompany(request: DemoRequest): Promise<Response> {
  const input = companyFindSchema.safeParse(request.body);
  if (!input.success) return invalid(input.error);
  const { name, list_id } = input.data;

  const state = getDemoState();
  const list = findList(state, list_id);
  if (list === undefined) return demoError("list_not_found", 404);
  if (list.type !== "companies") return demoError("invalid_list", 400);
  const inList = state.companies.filter((row) => row.list_ids.includes(list_id));
  if (findCompanyByName(inList, name) !== null) {
    return demoError("duplicate_company", 409);
  }

  const complete = Boolean(
    input.data.domain &&
      input.data.linkedin_url &&
      input.data.location &&
      input.data.industry &&
      input.data.size,
  );
  if (complete) {
    const typed = input.data;
    const location = await completeCity(request, typed.location!, name);
    let id = "";
    const saved = updateDemoState((draft) => {
      const tagged = (typed.tags ?? "")
        .split(",")
        .map((tag) => tag.trim())
        .filter((tag) => tag !== "")
        .map((tag) => createOrGetTag(draft, tag).tag);
      const unlisted = takeUnlisted(draft, name);
      id = unlisted?.id ?? newId();
      const company: CompanyRow = {
        id,
        name,
        website: typed.domain,
        location,
        industry: typed.industry!,
        size: typed.size!,
        linkedin_url: typed.linkedin_url!,
        priority: typed.priority ?? unlisted?.priority ?? null,
        bio: unlisted?.bio ?? null,
        logo_url: NO_LOGO,
        created_at: new Date().toISOString(),
        tags: tagged.length > 0 ? [...new Set(tagged)] : (unlisted?.tags ?? []),
        list_ids: [list_id],
      };
      draft.companies.unshift(company);
      return demoJson({ company, found: true }, 201);
    });
    void fillTypedCompany({ ...request, signal: undefined }, {
      id,
      name,
      website: typed.domain!,
    });
    return saved;
  }

  request.report?.(COMPANY_STAGES.search);
  const response = await request.serverFetch("/api/demo/company", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      name,
      email: null,
      job_title: null,
      location: null,
      logo_only: false,
      own_website: input.data.domain !== null,
      website: input.data.domain,
      linkedin_url: input.data.linkedin_url,
      find: true,
          }),
    signal: request.signal,
  });
  if (!response.ok) return response;
  const looked = (await response.json()) as DemoCompany;
  request.report?.(COMPANY_STAGES.finish);
  const written = await lookUpBio(request, {
    kind: "company",
    name,
    domain: domainOf(looked.website),
  });

  const typed = input.data;
  const location = typed.location
    ? await completeCity(request, typed.location, name)
    : null;

  // Cancelled or out of time: nothing is added.
  if (request.signal?.aborted) return demoError("find_timed_out", 408);

  return updateDemoState((draft) => {
    const tagged = (typed.tags ?? "")
      .split(",")
      .map((tag) => tag.trim())
      .filter((tag) => tag !== "")
      .map((tag) => createOrGetTag(draft, tag).tag);
    if (looked.logo.src) draft.logos[logoKey(name)] = looked.logo;
    const unlisted = takeUnlisted(draft, name);
    const company: CompanyRow = {
      id: unlisted?.id ?? newId(),
      name,
      website: looked.website ?? unlisted?.website ?? null,
      location: location ?? looked.location ?? unlisted?.location ?? null,
      industry: typed.industry || looked.industry || unlisted?.industry || null,
      size: typed.size || looked.size || unlisted?.size || null,
      linkedin_url:
        typed.linkedin_url ??
        looked.linkedin_url ??
        unlisted?.linkedin_url ??
        null,
      priority: typed.priority ?? unlisted?.priority ?? null,
      bio: written.bio ?? unlisted?.bio ?? null,
      logo_url: NO_LOGO,
      created_at: new Date().toISOString(),
      tags: tagged.length > 0 ? [...new Set(tagged)] : (unlisted?.tags ?? []),
      list_ids: [list_id],
    };
    draft.companies.unshift(company);
    const found = Boolean(company.location || company.industry || company.size);
    return demoJson({ company, found }, 201);
  });
}

/** Add company: saves what was typed and finds only its logo. */
function addTypedCompany(request: DemoRequest): Response | Promise<Response> {
  return withBody(companyManualSchema, request, async (input) => {
    const list = findList(getDemoState(), input.list_id);
    if (list === undefined) return demoError("list_not_found", 404);
    if (list.type !== "companies") return demoError("invalid_list", 400);

    const found = await lookUpCompany(request, {
      name: input.name,
      website: input.website,
      logoOnly: true,
    });
    const written = await lookUpBio(request, {
      kind: "company",
      name: input.name,
      domain: domainOf(input.website),
    });
    const location = await completeCity(request, input.location, input.name);
    return updateDemoState((draft) => {
      if (found?.logo.src) draft.logos[logoKey(input.name)] = found.logo;
      const unlisted = takeUnlisted(draft, input.name);
      const names = (input.tags ?? "")
        .split(",")
        .map((name) => name.trim())
        .filter((name) => name !== "");
      const company: CompanyRow = {
        id: unlisted?.id ?? newId(),
        name: input.name,
        website: input.website,
        location,
        industry: input.industry ?? null,
        size: input.size ?? null,
        linkedin_url: input.linkedin_url ?? null,
        priority: input.priority ?? unlisted?.priority ?? null,
        bio: unlisted?.bio ?? written.bio,
        logo_url: NO_LOGO,
        created_at: new Date().toISOString(),
        tags: [...new Set(names)].map((name) => createOrGetTag(draft, name).tag),
        list_ids: [input.list_id],
      };
      draft.companies.unshift(company);
      return demoJson({ company }, 201);
    });
  });
}

function patchCompany(request: DemoRequest): Response | Promise<Response> {
  return withId(request, "company_not_found", (id) =>
    withBody(companyUpdateSchema, request, async (input) => {
      if (input.location !== undefined) {
        const held = getDemoState().companies.find((row) => row.id === id);
        input.location = await completeCity(
          request,
          input.location,
          input.name ?? held?.name,
        );
      }
      return updateDemoState((draft) => {
        const company = draft.companies.find((row) => row.id === id);
        if (company === undefined) return demoError("company_not_found", 404);
        Object.assign(
          company,
          Object.fromEntries(
            Object.entries(input).filter(([, value]) => value !== undefined),
          ),
        );
        return demoJson({ company });
      });
    }),
  );
}

function deleteCompany(state: DemoState, id: string): boolean {
  const before = state.companies.length;
  state.companies = state.companies.filter((row) => row.id !== id);
  return state.companies.length < before;
}

function removeCompany(request: DemoRequest): Response {
  return withId(request, "company_not_found", (id) =>
    updateDemoState((draft) => deleteCompany(draft, id))
      ? noContent()
      : demoError("company_not_found", 404),
  );
}

function bulkCompanies(request: DemoRequest): Response {
  return withBody(bulkActionSchema, request, (input) => {
    if (input.action === "delete") {
      const deleted = updateDemoState(
        (draft) => input.ids.filter((id) => deleteCompany(draft, id)).length,
      );
      return demoJson({ deleted, failed: 0 });
    }
    return bulkSetLists("companies", input);
  });
}

/* Tags */

function createOrGetTag(state: DemoState, name: string) {
  const existing = state.tags.find(
    (tag) => tagNameKey(tag.name) === tagNameKey(name),
  );
  if (existing !== undefined) return { tag: existing, created: false };
  const tag: Tag = { id: newId(), name, color: null };
  state.tags.push(tag);
  return { tag, created: true };
}

function applyTag(company: CompanyRow, tag: Tag): void {
  if (company.tags.some((existing) => existing.id === tag.id)) return;
  company.tags = [...company.tags, { ...tag }].sort(compareTags);
}

function addTag(request: DemoRequest): Response {
  return withBody(tagCreateSchema, request, ({ name }) => {
    const result = updateDemoState((draft) => createOrGetTag(draft, name));
    return demoJson(result, result.created ? 201 : 200);
  });
}

function patchTag(request: DemoRequest): Response {
  return withId(request, "tag_not_found", (id) =>
    withBody(tagColorUpdateSchema, request, ({ color }) =>
      updateDemoState((draft) => {
        const tag = draft.tags.find((row) => row.id === id);
        if (tag === undefined) return demoError("tag_not_found", 404);
        tag.color = color;
        for (const company of draft.companies) {
          for (const applied of company.tags) {
            if (applied.id === id) applied.color = color;
          }
        }
        return demoJson({ tag });
      }),
    ),
  );
}

function removeTag(request: DemoRequest): Response {
  return withId(request, "tag_not_found", (id) =>
    updateDemoState((draft) => {
      if (!draft.tags.some((row) => row.id === id)) {
        return demoError("tag_not_found", 404);
      }
      draft.tags = draft.tags.filter((row) => row.id !== id);
      for (const company of draft.companies) {
        company.tags = company.tags.filter((row) => row.id !== id);
      }
      return noContent();
    }),
  );
}

/** POST adds `tag_id` from the body; DELETE takes it from the query. */
function companyTag(request: DemoRequest, remove: boolean): Response {
  return withId(request, "company_not_found", (id) => {
    const parsed = tagLinkSchema.safeParse(
      remove
        ? { tag_id: request.url.searchParams.get("tag_id") ?? undefined }
        : request.body,
    );
    if (!parsed.success) return invalid(parsed.error);

    return updateDemoState((draft) => {
      const company = draft.companies.find((row) => row.id === id);
      if (company === undefined) return demoError("company_not_found", 404);
      const tag = draft.tags.find((row) => row.id === parsed.data.tag_id);
      if (tag === undefined) return demoError("tag_not_found", 404);
      if (remove) {
        company.tags = company.tags.filter((row) => row.id !== tag.id);
        return noContent();
      }
      applyTag(company, tag);
      return demoJson({ ok: true, tag });
    });
  });
}

/* Autofill: fills only empty fields, always with sample values. */

function autofill(request: DemoRequest): Response {
  return withBody(autofillBodySchema, request, ({ kind, ids }) =>
    updateDemoState((draft) => {
      const results = [...new Set(ids)].map((id) => {
        const values: Record<string, string> = {};
        const not_found: string[] = [];

        if (kind === "leads") {
          const lead = draft.leads.find((row) => row.id === id);
          if (lead === undefined) return { id, values, not_found };
          for (const field of missingLeadFields(lead)) {
            const value = {
              job_title: SAMPLE_JOB_TITLE,
              company: SAMPLE_COMPANY,
              location: SAMPLE_LOCATION,
              email: sampleEmail(lead.full_name),
              linkedin_url: sampleLinkedIn(lead.full_name),
            }[field];
            if (field === "email" && emailTaken(draft, value, id)) {
              not_found.push(field);
              continue;
            }
            lead[field] = value;
            values[field] = value;
            if (field === "company") ensureCompany(draft, value);
          }
          return { id, values, not_found };
        }

        const company = draft.companies.find((row) => row.id === id);
        if (company === undefined) return { id, values, not_found };
        for (const field of missingCompanyFields(company)) {
          const value = {
            website: `https://${slug(company.name)}.example.com/`,
            location: SAMPLE_LOCATION,
            industry: SAMPLE_INDUSTRY,
            size: SAMPLE_SIZE,
            linkedin_url: sampleCompanyLinkedIn(company.name),
          }[field];
          company[field] = value;
          values[field] = value;
        }
        return { id, values, not_found };
      });
      return demoJson({ results });
    }),
  );
}

/* CSV import: the file is read in the tab and never leaves it. */

const importMetaSchema = z.object({
  kind: z.enum(["leads", "companies"]),
  list_id: z.uuid("Choose a valid list."),
  mapping: z.record(z.string(), z.number().int().min(0).nullable()),
});

const BAD_SETTINGS = "Check the import settings and try again.";

async function importCsv(request: DemoRequest): Promise<Response> {
  const form = request.body;
  const file = form instanceof FormData ? form.get("file") : null;
  if (!(form instanceof FormData) || !(file instanceof Blob)) {
    return demoError("invalid_request", 400, {
      message: "Send the CSV file and import settings.",
    });
  }
  if (file.size > MAX_IMPORT_BYTES) {
    return demoError("csv_too_large", 413, {
      message: "Files must be 2 MB or smaller.",
    });
  }

  let mapping: unknown = null;
  try {
    mapping = JSON.parse(String(form.get("mapping")));
  } catch {
    // Rejected by the schema below.
  }
  const meta = importMetaSchema.safeParse({
    kind: form.get("kind"),
    list_id: form.get("list_id"),
    mapping,
  });
  if (!meta.success) {
    return demoError("invalid_request", 400, { message: BAD_SETTINGS });
  }
  const { kind, list_id: listId, mapping: columns } = meta.data;
  if (
    csvFields(kind).some(
      (field) => field.required && (columns[field.key] ?? null) === null,
    )
  ) {
    return demoError("invalid_request", 400, {
      message: "Map every required field.",
    });
  }

  let parsed;
  try {
    parsed = parseCsv(await file.text());
  } catch (error) {
    return demoError("csv_malformed", 400, {
      message:
        error instanceof CsvParseError
          ? error.message
          : "That CSV could not be read.",
    });
  }
  if (parsed.rows.length === 0) {
    return demoError("csv_empty", 422, {
      message: "That file has no data rows.",
    });
  }
  if (parsed.rows.length > MAX_IMPORT_ROWS) {
    return demoError("csv_too_large", 413, {
      message: "Up to 1000 rows per import.",
    });
  }

  const list = findList(getDemoState(), listId);
  if (list === undefined) {
    return demoError("list_not_found", 404, {
      message: "That list no longer exists.",
    });
  }
  if (list.type !== kind) {
    return demoError("invalid_list", 400, {
      message: "That list is for a different record type.",
    });
  }

  // Lone cities are completed first, one request per city and company.
  const cities = new Map<string, string>();
  const locationColumn = columns.location;
  const contextColumn = kind === "leads" ? columns.company : columns.name;
  if (locationColumn !== null && locationColumn !== undefined) {
    for (const row of parsed.rows) {
      const typed = (row[locationColumn] ?? "").trim();
      if (cities.has(typed) || cityOnly(typed) === null) continue;
      if (cities.size >= MAX_IMPORT_CITIES) break;
      const context =
        contextColumn === null || contextColumn === undefined
          ? null
          : (row[contextColumn] ?? null);
      cities.set(
        typed,
        (await completeCity(request, typed, context)) ?? typed,
      );
    }
  }
  const located = (value: string | null): string | null =>
    value === null ? null : (cities.get(value) ?? value);

  return updateDemoState((draft) => {
    let imported = 0;
    let skipped = 0;
    let failed = 0;
    const errors: CsvImportError[] = [];

    parsed.rows.forEach((row, index) => {
      const cell = (key: string): string | null => {
        const column = columns[key];
        return (column === null || column === undefined
          ? ""
          : (row[column] ?? "")
        ).trim() || null;
      };
      const note = (message: string) => {
        if (errors.length < 20) errors.push({ row: index + 2, message });
      };
      const created_at = new Date().toISOString();

      if (kind === "leads") {
        const lead = leadCreateSchema.safeParse({
          full_name: cell("full_name") ?? "",
          email: cell("email"),
          linkedin_url: cell("linkedin_url"),
          company: cell("company"),
          job_title: cell("job_title"),
          location: located(cell("location")),
          phone: cell("phone"),
          list_ids: [listId],
        });
        if (!lead.success) {
          failed += 1;
          note(lead.error.issues[0]?.message ?? "Could not import this row");
          return;
        }
        if (lead.data.email && emailTaken(draft, lead.data.email)) {
          skipped += 1;
          note("Duplicate email");
          return;
        }
        draft.leads.unshift({
          ...lead.data,
          id: newId(),
          bio: sampleBio(lead.data.full_name, "person"),
          created_at,
        });
        ensureCompany(draft, lead.data.company);
      } else {
        const company = companyCreateSchema.safeParse({
          name: cell("name") ?? "",
          website: cell("website"),
          location: located(cell("location")),
          industry: cell("industry"),
          size: cell("size"),
          linkedin_url: cell("linkedin_url"),
          list_id: listId,
        });
        if (!company.success) {
          failed += 1;
          note(company.error.issues[0]?.message ?? "Could not import this row");
          return;
        }
        const added: CompanyRow = {
          id: newId(),
          name: company.data.name,
          website: company.data.website,
          location: company.data.location,
          industry: company.data.industry,
          size: company.data.size,
          linkedin_url: company.data.linkedin_url,
          priority: null,
          bio: sampleBio(company.data.name, "company"),
          logo_url: NO_LOGO,
          created_at,
          tags: [],
          list_ids: [listId],
        };
        for (const part of (cell("tags") ?? "").split(";").slice(0, 10)) {
          const name = tagCreateSchema.safeParse({ name: part });
          if (name.success) {
            applyTag(added, createOrGetTag(draft, name.data.name).tag);
          }
        }
        const unlisted = takeUnlisted(draft, added.name);
        if (unlisted !== null) {
          added.id = unlisted.id;
          added.website ??= unlisted.website;
          added.location ??= unlisted.location;
          added.industry ??= unlisted.industry;
          added.size ??= unlisted.size;
          added.linkedin_url ??= unlisted.linkedin_url;
          added.priority = unlisted.priority;
          added.bio = unlisted.bio;
        }
        draft.companies.unshift(added);
      }
      imported += 1;
    });

    return demoJson({ list_id: listId, imported, skipped, failed, errors });
  });
}

/* Folders and lists */

function getByType(
  request: DemoRequest,
  run: (state: DemoState, type: ListType) => unknown,
): Response {
  const parsed = listQuerySchema.safeParse({
    type: request.url.searchParams.get("type"),
  });
  return parsed.success
    ? demoJson(run(getDemoState(), parsed.data.type))
    : invalid(parsed.error);
}

function createFolder(request: DemoRequest): Response {
  return withBody(folderCreateSchema, request, (input) => {
    const folder = { id: newId(), ...input, color: null, position: null };
    updateDemoState((draft) => {
      draft.folders.push(folder);
    });
    return demoJson({ folder }, 201);
  });
}

function patchFolder(request: DemoRequest): Response {
  return withId(request, "folder_not_found", (id) =>
    withBody(folderUpdateSchema, request, (input) =>
      updateDemoState((draft) => {
        const folder = draft.folders.find((row) => row.id === id);
        if (folder === undefined) return demoError("folder_not_found", 404);
        if (input.name !== undefined) folder.name = input.name;
        if (input.color !== undefined) folder.color = input.color;
        return demoJson({ folder });
      }),
    ),
  );
}

function removeFolder(request: DemoRequest): Response {
  return withId(request, "folder_not_found", (id) =>
    updateDemoState((draft) => {
      if (!draft.folders.some((row) => row.id === id)) {
        return demoError("folder_not_found", 404);
      }
      draft.folders = draft.folders.filter((row) => row.id !== id);
      for (const list of draft.lists) {
        if (list.folder_id === id) list.folder_id = null;
      }
      return noContent();
    }),
  );
}

function reorderFolders(request: DemoRequest): Response {
  return withBody(folderReorderSchema, request, ({ type, ids }) =>
    updateDemoState((draft) => {
      const current = draft.folders
        .filter((folder) => folder.type === type)
        .map((folder) => folder.id);
      if (!sameSet(ids, current)) return demoError("invalid_request", 400);
      position(draft.folders, ids);
      return demoJson({ ok: true });
    }),
  );
}

function createList(request: DemoRequest): Response {
  return withBody(listCreateSchema, request, (input) => {
    const folderId = input.folder_id ?? null;
    if (!folderMatches(getDemoState(), folderId, input.type)) {
      return demoError("invalid_folder", 400);
    }
    const list: AudienceList = {
      id: newId(),
      name: input.name,
      type: input.type,
      folder_id: folderId,
      position: null,
    };
    updateDemoState((draft) => {
      draft.lists.push(list);
    });
    return demoJson({ list }, 201);
  });
}

function patchList(request: DemoRequest): Response {
  return withId(request, "list_not_found", (id) =>
    withBody(listUpdateSchema, request, (input) =>
      updateDemoState((draft) => {
        const list = findList(draft, id);
        if (list === undefined) return demoError("list_not_found", 404);
        const folderId = input.folder_id;
        if (folderId !== undefined && folderId !== list.folder_id) {
          if (!folderMatches(draft, folderId, list.type)) {
            return demoError("invalid_folder", 400);
          }
          moveList(draft, list, folderId, [
            ...containerIds(draft, list.type, folderId),
            id,
          ]);
        }
        if (input.name !== undefined) list.name = input.name;
        return demoJson({ list });
      }),
    ),
  );
}

function removeList(request: DemoRequest): Response {
  return withId(request, "list_not_found", (id) =>
    updateDemoState((draft) => {
      if (findList(draft, id) === undefined) {
        return demoError("list_not_found", 404);
      }
      draft.lists = draft.lists.filter((list) => list.id !== id);
      for (const row of [...draft.leads, ...draft.companies]) {
        row.list_ids = row.list_ids.filter((listId) => listId !== id);
      }
      return noContent();
    }),
  );
}

function reorderLists(request: DemoRequest): Response {
  return withBody(listReorderSchema, request, (input) =>
    updateDemoState((draft) => {
      const current = containerIds(draft, input.type, input.folder_id);
      if (!sameSet(input.ids, current)) {
        return demoError("invalid_request", 400);
      }
      position(draft.lists, input.ids);
      return demoJson({ ok: true });
    }),
  );
}

function moveListRoute(request: DemoRequest): Response {
  return withBody(listMoveSchema, request, (input) =>
    updateDemoState((draft) => {
      const list = findList(draft, input.list_id);
      if (
        list === undefined ||
        !folderMatches(draft, input.folder_id, list.type)
      ) {
        return demoError("invalid_request", 400);
      }
      const target = new Set(containerIds(draft, list.type, input.folder_id));
      target.add(list.id);
      if (!sameSet(input.ids, [...target])) {
        return demoError("invalid_request", 400);
      }
      moveList(draft, list, input.folder_id, input.ids);
      return demoJson({ ok: true });
    }),
  );
}

function addMember(request: DemoRequest): Response {
  return withId(request, "list_not_found", (id) =>
    withBody(listMemberSchema, request, ({ member_id }) =>
      updateDemoState((draft) => {
        const list = findList(draft, id);
        if (list === undefined) return demoError("list_not_found", 404);
        const rows = list.type === "leads" ? draft.leads : draft.companies;
        if (!rows.some((row) => row.id === member_id)) {
          return demoError("member_not_found", 404);
        }
        setMemberLists(rows, [member_id], [id], []);
        return demoJson({ ok: true, type: list.type });
      }),
    ),
  );
}

/** Moves the row itself, so the one array stays every list's display order. */
function reorderRows<T extends { id: string }>(
  rows: T[],
  movedId: string,
  anchor: { beforeId: string } | { afterId: string },
): T[] {
  const ids = rows.map((row) => row.id);
  const next =
    "beforeId" in anchor
      ? moveIdBefore(ids, movedId, anchor.beforeId)
      : moveIdAfter(ids, movedId, anchor.afterId);
  const byId = new Map(rows.map((row) => [row.id, row]));
  return next.map((id) => byId.get(id)!);
}

function reorderMembers(request: DemoRequest): Response {
  return withId(request, "list_not_found", (id) =>
    withBody(memberOrderSchema, request, ({ moved_id, anchor }) =>
      updateDemoState((draft) => {
        const list = findList(draft, id);
        if (list === undefined) return demoError("list_not_found", 404);
        const anchorId =
          "beforeId" in anchor ? anchor.beforeId : anchor.afterId;
        const rows = list.type === "leads" ? draft.leads : draft.companies;
        const isMember = (memberId: string) =>
          rows.some((row) => row.id === memberId && row.list_ids.includes(id));
        if (!isMember(moved_id) || !isMember(anchorId)) {
          return demoError("invalid_request", 400);
        }
        if (list.type === "leads") {
          draft.leads = reorderRows(draft.leads, moved_id, anchor);
        } else {
          draft.companies = reorderRows(draft.companies, moved_id, anchor);
        }
        return demoJson({ ok: true });
      }),
    ),
  );
}

/* Templates */

function createTemplate(request: DemoRequest): Response {
  return withBody(templateCreateSchema, request, (input) => {
    const template: DemoTemplate = {
      id: newId(),
      ...input,
      created_at: new Date().toISOString(),
    };
    return updateDemoState((draft) => {
      // Directly below the default, which keeps its place.
      draft.templates.splice(1, 0, template);
      return demoJson(
        {
          template: templatesView(draft).find((row) => row.id === template.id),
        },
        201,
      );
    });
  });
}

function patchTemplate(request: DemoRequest): Response {
  return withId(request, "template_not_found", (id) =>
    withBody(templateUpdateSchema, request, (input) =>
      updateDemoState((draft) => {
        const template = draft.templates.find((row) => row.id === id);
        if (template === undefined) {
          return demoError("template_not_found", 404);
        }
        if (input.name !== undefined) template.name = input.name;
        if (input.subject !== undefined) template.subject = input.subject;
        if (input.body !== undefined) template.body = input.body;
        return demoJson({
          template: templatesView(draft).find((row) => row.id === id),
        });
      }),
    ),
  );
}

function removeTemplate(request: DemoRequest): Response {
  return withId(request, "template_not_found", (id) =>
    updateDemoState((draft) => {
      if (!draft.templates.some((row) => row.id === id)) {
        return demoError("template_not_found", 404);
      }
      if (draft.steps.some((step) => step.template_id === id)) {
        return demoError("template_in_use", 409, {
          message:
            "This template is used by a signal step and cannot be deleted.",
        });
      }
      draft.templates = draft.templates.filter((row) => row.id !== id);
      return noContent();
    }),
  );
}

function reorderTemplates(request: DemoRequest): Response {
  return withBody(templateOrderSchema, request, ({ ids }) =>
    updateDemoState((draft) => {
      if (!sameSet(ids, draft.templates.map((row) => row.id))) {
        return demoError("invalid_request", 400);
      }
      draft.templates = ids.map(
        (id) => draft.templates.find((row) => row.id === id)!,
      );
      return demoJson({ ok: true });
    }),
  );
}

function previewTemplate(request: DemoRequest): Response {
  return withBody(templatePreviewSchema, request, (input) => {
    const { subject, body, unresolved } = renderTemplate({
      subject: input.subject,
      body: input.body,
      lead: input.sample_lead ?? SAMPLE_LEAD,
    });
    return demoJson({ subject, body, unresolved });
  });
}

/* Routes: fixed paths come before the `:id` patterns they would also match. */

const ID = "(?<id>[^/]+)";

function route(
  method: DemoRoute["method"],
  path: string,
  handle: DemoRoute["handle"],
): DemoRoute {
  return { method, pattern: new RegExp(`^/api/${path}$`), handle };
}

export const networkRoutes: DemoRoute[] = [
  route("GET", "leads", getLeads),
  route("POST", "leads", tracked(addLead)),
  route("POST", "leads/manual", addContact),
  route("POST", "leads/bulk", bulkLeads),
  route("GET", `leads/${ID}/profile`, personProfile),
  route("POST", `leads/${ID}/bio`, (request) => bio("person", request)),
  route("GET", `leads/${ID}`, getOneLead),
  route("PATCH", `leads/${ID}`, patchLead),
  route("DELETE", `leads/${ID}`, removeLead),

  route("GET", "companies", getCompanies),
  route("POST", "companies/find", tracked(findCompany)),
  route("POST", "companies/manual", addTypedCompany),
  route("POST", "companies/bulk", bulkCompanies),
  // Logos are not searched for; cards keep what the records have.
  route("POST", "companies/logo", () => demoJson({ logo: { src: null, background: null } })),
  route("GET", "companies/profile", unsavedCompanyProfile),
  route("GET", `companies/${ID}/profile`, companyProfile),
  route("POST", `companies/${ID}/bio`, (request) => bio("company", request)),
  route("POST", `companies/${ID}/tags`, (request) => companyTag(request, false)),
  route("DELETE", `companies/${ID}/tags`, (request) => companyTag(request, true)),
  route("PATCH", `companies/${ID}`, patchCompany),
  route("DELETE", `companies/${ID}`, removeCompany),

  route("GET", "tags", () => demoJson({ tags: tagsView(getDemoState()) })),
  route("POST", "tags", addTag),
  route("PATCH", `tags/${ID}`, patchTag),
  route("DELETE", `tags/${ID}`, removeTag),

  route("POST", "autofill", autofill),
  route("POST", "import/csv", importCsv),

  route("GET", "folders", (request) =>
    getByType(request, (state, type) => ({
      folders: state.folders
        .filter((folder) => folder.type === type)
        .sort(compareByPosition),
    })),
  ),
  route("POST", "folders", createFolder),
  route("POST", "folders/reorder", reorderFolders),
  route("PATCH", `folders/${ID}`, patchFolder),
  route("DELETE", `folders/${ID}`, removeFolder),

  route("GET", "lists", (request) =>
    getByType(request, (state, type) => ({
      lists: state.lists
        .filter((list) => list.type === type)
        .sort(compareByPosition),
    })),
  ),
  route("POST", "lists", createList),
  route("POST", "lists/reorder", reorderLists),
  route("POST", "lists/move", moveListRoute),
  route("POST", `lists/${ID}/members`, addMember),
  route("POST", `lists/${ID}/reorder`, reorderMembers),
  route("PATCH", `lists/${ID}`, patchList),
  route("DELETE", `lists/${ID}`, removeList),

  route("GET", "templates", () =>
    demoJson({ templates: templatesView(getDemoState()) }),
  ),
  route("POST", "templates", createTemplate),
  route("POST", "templates/preview", previewTemplate),
  route("POST", "templates/reorder", reorderTemplates),
  route("PATCH", `templates/${ID}`, patchTemplate),
  route("DELETE", `templates/${ID}`, removeTemplate),
];
