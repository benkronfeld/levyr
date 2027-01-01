import { findCompanyByName } from "@/lib/companies/for-lead";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { leadCreateSchema } from "@/lib/leads/schema";

import { logoKey } from "@/lib/companies/logo-key";

import { DEMO_LOGOS } from "./fixtures/logos";
import { networkFixtures, NO_LOGO } from "./fixtures/network";
import { handleDemoRequest } from "./router";
import { getDemoState, resetDemoState, updateDemoState } from "./store";
import { listTreeView, templatesView } from "./handlers/network";

const serverFetch = vi.fn<typeof fetch>();

async function call(method: string, path: string, body?: unknown) {
  const response = await handleDemoRequest(
    new URL(path, "http://demo.test"),
    {
      method,
      body: body instanceof FormData ? body : JSON.stringify(body),
    },
    serverFetch,
  );
  return {
    status: response.status,
    body: response.status === 204 ? null : await response.json(),
  };
}

const state = () => getDemoState();
const leadList = () => state().lists.find((list) => list.type === "leads")!.id;
const companyList = () =>
  state().lists.find((list) => list.type === "companies")!.id;

beforeEach(() => {
  serverFetch.mockReset();
  resetDemoState();
  // Outreach data is another slice; these tests add what they need.
  updateDemoState((draft) => {
    draft.sequences = [];
    draft.steps = [];
    draft.overrides = [];
    draft.enrollments = [];
    draft.messages = [];
    draft.events = [];
  });
});

describe("network fixtures", () => {
  const data = networkFixtures(new Date("2026-06-01T12:00:00Z"));
  const listType = new Map(data.lists.map((list) => [list.id, list.type]));

  it("uses unique valid ids and real list references", () => {
    const ids = [
      ...data.folders,
      ...data.lists,
      ...data.leads,
      ...data.companies,
      ...data.tags,
      ...data.templates,
    ].map((row) => row.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(z.uuid().safeParse(id).success).toBe(true);

    for (const lead of data.leads) {
      expect(lead.list_ids.length).toBeGreaterThan(0);
      for (const id of lead.list_ids) expect(listType.get(id)).toBe("leads");
      expect(leadCreateSchema.safeParse(lead).success).toBe(true);
    }
    for (const company of data.companies) {
      for (const id of company.list_ids) {
        expect(listType.get(id)).toBe("companies");
      }
      expect(company.logo_url).toBe(NO_LOGO);
    }
  });

  it("holds only fictional addresses and profiles", () => {
    for (const lead of data.leads) {
      if (lead.email !== null) expect(lead.email).toMatch(/@example\.com$/);
      if (lead.linkedin_url !== null) {
        expect(lead.linkedin_url).toContain("/in/demo-fictional-");
      }
      // Made-up people are never given a founder or executive title.
      expect(lead.job_title).not.toMatch(/founder|chief|\bC[ETFO]O\b/i);
    }
  });

  it("answers the assistant's example questions", () => {
    const recruiters = data.leads.filter((lead) =>
      /recruiter/i.test(lead.job_title ?? ""),
    );
    expect(recruiters.some((lead) => lead.location === "New York, NY")).toBe(
      true,
    );
  });
});

describe("leads", () => {
  const found = {
    company: "Acme",
    job_title: "Engineer",
    location: "Boston, MA",
    linkedin_url: null,
  };
  const body = () => ({
    full_name: "Test Person",
    domain: "acme.com",
    list_ids: [leadList()],
  });

  it("adds what the server's search found, with no made-up email", async () => {
    serverFetch.mockResolvedValueOnce(Response.json(found));

    const added = await call("POST", "/api/leads", body());

    expect(added.status).toBe(201);
    expect(added.body.lead).toMatchObject({ ...found, email: null });
    expect(state().leads[0].id).toBe(added.body.lead.id);
    expect(serverFetch.mock.calls[0][0]).toBe("/api/demo/find");
  });

  it("adds nothing when the search is refused", async () => {
    serverFetch.mockResolvedValueOnce(
      Response.json({ error: "demo_search_exhausted" }, { status: 402 }),
    );
    const before = state().leads.length;

    const refused = await call("POST", "/api/leads", body());

    expect(refused.body.error).toBe("demo_search_exhausted");
    expect(state().leads).toHaveLength(before);
  });

  it("pages, searches, edits, and reorders a list", async () => {
    const listId = leadList();
    const path = `/api/leads?list_id=${listId}`;
    const [first, second] = (await call("GET", path)).body.leads;

    await call("POST", `/api/lists/${listId}/reorder`, {
      moved_id: second.id,
      before_id: first.id,
    });
    expect((await call("GET", path)).body.leads[0].id).toBe(second.id);

    const patched = await call("PATCH", `/api/leads/${first.id}`, {
      company: "Renamed Works",
    });
    expect(patched.body.lead.company).toBe("Renamed Works");
    expect((await call("GET", `${path}&q=renamed`)).body.total).toBe(1);
  });

  it("protects a lead a running sequence has emailed", async () => {
    const id = state().leads[0].id;
    updateDemoState((draft) => {
      draft.sequences.push({
        id: "s",
        status: "active",
        audience_lead_ids: [id],
      } as never);
      draft.enrollments.push({
        id: "e",
        sequence_id: "s",
        lead_id: id,
        status: "active",
      });
      draft.messages.push({ enrollment_id: "e", status: "sent" } as never);
    });
    const refused = await call("DELETE", `/api/leads/${id}`);
    expect(refused.status).toBe(409);
    expect(refused.body.error).toBe("lead_in_enrollments");

    const bulk = await call("POST", "/api/leads/bulk", {
      action: "delete",
      ids: [id, state().leads[1].id],
    });
    expect(bulk.body).toEqual({ deleted: 1, blocked: 1, failed: 0 });
  });

  it("autofills only empty fields with sample values", async () => {
    const lead = state().leads.find((row) => row.email === null)!;
    const { body } = await call("POST", "/api/autofill", {
      kind: "leads",
      ids: [lead.id],
    });
    // Priority is only ever set by hand.
    expect(Object.keys(body.results[0].values)).toEqual(["email"]);
  });

  it("imports a CSV without sending it anywhere", async () => {
    const listId = leadList();
    const form = new FormData();
    form.append(
      "file",
      new File(["Name,Email\nA One,a.one@example.com\n,x\n"], "a.csv"),
    );
    form.append("kind", "leads");
    form.append("list_id", listId);
    form.append("mapping", JSON.stringify({ full_name: 0, email: 1 }));
    const { body } = await call("POST", "/api/import/csv", form);
    expect(body).toMatchObject({ imported: 1, failed: 1, skipped: 0 });
    expect(state().leads[0].full_name).toBe("A One");
  });
});

describe("companies, lists, and templates", () => {
  it("adds a sample company and tag", async () => {
    const added = await call("POST", "/api/companies/manual", {
      name: "New Co",
      website: "newco.com",
      list_id: companyList(),
    });
    expect(added.status).toBe(201);
    const { id } = added.body.company;

    const tag = await call("POST", "/api/tags", { name: "fintech" });
    expect(tag.status).toBe(200);
    await call("POST", `/api/companies/${id}/tags`, {
      tag_id: tag.body.tag.id,
    });
    await call("PATCH", `/api/tags/${tag.body.tag.id}`, { color: "red" });
    expect(state().companies[0].tags).toMatchObject([{ color: "red" }]);
  });

  it("saves only what was typed about a company, plus its logo", async () => {
    serverFetch.mockResolvedValueOnce(
      Response.json({
        name: "Typed Co",
        website: null,
        location: null,
        industry: null,
        size: null,
        linkedin_url: null,
        tags: [],
        logo: { src: "data:image/png;base64,AA==", background: null },
      }),
    );
    const added = await call("POST", "/api/companies/manual", {
      name: "Typed Co",
      website: "typed.co",
      list_id: companyList(),
    });

    expect(added.body.company).toMatchObject({
      industry: null,
      size: null,
      location: null,
      linkedin_url: null,
      tags: [],
    });
    expect(
      JSON.parse(serverFetch.mock.calls[0][1]?.body as string),
    ).toMatchObject({ name: "Typed Co", logo_only: true });
    expect(state().logos[logoKey("Typed Co")]?.src).toContain("data:image");
  });

  it("creates, moves, and deletes a list", async () => {
    const folder = state().folders.find((row) => row.type === "leads")!;
    const created = await call("POST", "/api/lists", {
      name: "Temp",
      type: "leads",
    });
    const { id } = created.body.list;
    await call("PATCH", `/api/lists/${id}`, { folder_id: folder.id });
    const group = listTreeView(state(), "leads").folders.find(
      (row) => row.folder.id === folder.id,
    )!;
    expect(group.lists.at(-1)?.id).toBe(id);

    expect((await call("DELETE", `/api/lists/${id}`)).status).toBe(204);
    expect(state().lists.some((list) => list.id === id)).toBe(false);
  });

  it("keeps the default template first and blocks deleting a used one", async () => {
    const [first] = state().templates;
    const created = await call("POST", "/api/templates", {
      name: "Second",
      body: "<p>Hello {{first_name}}</p>",
    });
    expect(state().templates[1].id).toBe(created.body.template.id);

    updateDemoState((draft) => {
      draft.steps.push({ template_id: first.id } as never);
    });
    const refused = await call("DELETE", `/api/templates/${first.id}`);
    expect(refused.body.error).toBe("template_in_use");
    expect(templatesView(state())[0].open_rate.rate).toBeNull();
  });
});

describe("demo profiles", () => {
  it("creates an unlisted record for a newly named company, then adopts it", async () => {
    const lead = state().leads[0]!;
    serverFetch.mockResolvedValueOnce(
      Response.json({
        name: "Acme Labs",
        website: "https://acmelabs.com",
        location: "Boston, MA",
        industry: "Robotics",
        size: "51-200",
        linkedin_url: "https://www.linkedin.com/company/acme-labs",
        logo: { src: "data:image/png;base64,AA==", background: null },
      }),
    );
    await call("PATCH", `/api/leads/${lead.id}`, { company: "Acme Labs" });

    const record = findCompanyByName(state().companies, "Acme Labs")!;
    expect(record).toMatchObject({
      list_ids: [],
      website: "https://acmelabs.com",
      industry: "Robotics",
      size: "51-200",
      tags: [],
    });
    expect(state().logos[logoKey("Acme Labs")]?.src).toContain("data:image");

    const list = state().lists.find((row) => row.type === "companies")!;
    const added = await call("POST", "/api/companies/manual", {
      name: "Acme Labs, Inc.",
      website: "https://acme.example.com",
      list_id: list.id,
    });
    expect(added.body.company.id).toBe(record.id);
    expect(
      state().companies.filter((row) => row.id === record.id),
    ).toHaveLength(1);
  });

  it("lists a company's contacts, and a contact opens with an empty history", async () => {
    const company = state().companies[0]!;
    updateDemoState((draft) => {
      draft.leads[0]!.company = `${company.name}, Inc.`;
    });

    const result = await call("GET", `/api/companies/${company.id}/profile`);
    expect(result.status).toBe(200);
    expect(
      result.body.profile.contacts.map((row: { id: string }) => row.id),
    ).toContain(state().leads[0]!.id);

    const person = await call(
      "GET",
      `/api/leads/${state().leads[0]!.id}/profile`,
    );
    expect(person.body.profile.history).toEqual([]);
    expect(person.body.profile.history_partial).toBe(false);
    const lead = await call("GET", `/api/leads/${state().leads[0]!.id}`);
    expect(lead.body.lead.id).toBe(state().leads[0]!.id);
    expect(serverFetch).not.toHaveBeenCalled();
  });
});

describe("demo sample companies", () => {
  const { companies, leads } = networkFixtures(
    new Date("2026-12-26T12:00:00Z"),
  );

  it("have details and an inline logo", () => {
    for (const company of companies) {
      expect(company.website).not.toBeNull();
      expect(company.location).not.toBeNull();
      expect(company.size).not.toBeNull();
      expect(company.bio).not.toBeNull();
      expect(DEMO_LOGOS[logoKey(company.name)]?.src).toMatch(
        /^data:image\/png;base64,/,
      );
    }
  });

  it("cover every company a sample person names", () => {
    const names = new Set(companies.map((company) => company.name));
    for (const lead of leads) {
      if (lead.company !== null) expect(names).toContain(lead.company);
    }
  });
});

describe("demo chat changes", () => {
  /** Asks a question whose answer prepares changes, and reads the saved chat. */
  async function propose() {
    const lead = state().leads[0]!;
    const company = state().companies[0]!;
    serverFetch.mockResolvedValueOnce(
      Response.json({
        answer: "Done.",
        actions: ["Created a list"],
        plan: ["Create a list"],
        ops: [
          {
            group: 0,
            op: "create_list",
            id: "temp",
            name: "Warm",
            type: "leads",
          },
          { group: 0, op: "add_member", list_id: "temp", lead_id: lead.id },
          { group: 0, op: "set_priority", lead_id: lead.id, priority: "high" },
          {
            group: 0,
            op: "tag_company",
            company_id: company.id,
            tag: "Chat tag",
          },
          {
            group: 0,
            op: "create_template",
            input: { name: "Follow-up", subject: null, body: "<p>Hi</p>" },
          },
        ],
      }),
    );
    const response = await call("POST", "/api/chat", {
      messages: [{ role: "user", content: "Do it" }],
    });
    const answered = response.body;
    expect(answered.actions).toEqual([]);
    expect(answered).not.toHaveProperty("ops");
    expect(answered.proposal.status).toBe("pending");
    const decide = (approve: boolean) =>
      call(
        "POST",
        `/api/chats/${answered.chat.id}/proposals/${answered.proposal.id}`,
        { approve },
      );
    return { lead, company, decide };
  }

  it("changes nothing until approved, then changes once", async () => {
    const templates = state().templates.length;
    const { lead, decide } = await propose();
    expect(state().lists.find((row) => row.name === "Warm")).toBeUndefined();
    expect(state().templates).toHaveLength(templates);
    expect(state().leads[0]!.priority).toBe(lead.priority);

    const approved = await decide(true);
    expect(approved.body.actions).toEqual(["Created a list"]);
    expect(approved.body.proposal.status).toBe("done");
    expect((await decide(true)).status).toBe(404);

    const list = state().lists.find((row) => row.name === "Warm")!;
    expect(state().leads[0]).toMatchObject({ priority: "high" });
    expect(state().leads[0]!.list_ids).toContain(list.id);
    expect(state().companies[0]!.tags.map((tag) => tag.name)).toContain(
      "Chat tag",
    );
    expect(state().templates[1]!.name).toBe("Follow-up");
    expect(state().templates).toHaveLength(templates + 1);
  });

  it("changes nothing when cancelled", async () => {
    const templates = state().templates.length;
    const { decide } = await propose();
    expect((await decide(false)).body.proposal.status).toBe("cancelled");
    expect((await decide(true)).status).toBe(404);
    expect(state().templates).toHaveLength(templates);
    expect(state().lists.find((row) => row.name === "Warm")).toBeUndefined();
  });
});
