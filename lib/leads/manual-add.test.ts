import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/ai/deepseek", () => ({
  generateJson: vi.fn(),
  isDeepseekConfigured: () => true,
}));
vi.mock("@/lib/providers/tavily", () => ({
  isTavilyConfigured: () => true,
  searchTavily: vi.fn(async () => ({
    results: [{ title: "Jane Doe", url: "https://x.com", content: "", score: 1 }],
  })),
}));
vi.mock("@/lib/bio/service", () => ({
  websiteDomain: (url: string | null) =>
    url === null ? null : new URL(url).hostname,
}));
vi.mock("@/lib/companies/ensure", () => ({
  CONFIRMED_BY_SEARCH: "confirmed",
  isCompanyName: (name: string) => name !== "Stealth",
  prepareCompany: vi.fn(),
  searchWebsite: vi.fn(),
}));
vi.mock("@/lib/companies/from-email", () => ({
  companyFromEmail: vi.fn(async () => null),
}));
vi.mock("@/lib/supabase/companies", () => ({ listCompaniesByName: vi.fn() }));
vi.mock("@/lib/supabase/leads", () => ({
  createLead: vi.fn(async (data) => data),
}));
vi.mock("@/lib/usage/context", () => ({
  withUsageFeature: (_feature: string, run: () => unknown) => run(),
}));
vi.mock("./add-service", () => ({
  fieldsFromDomain: vi.fn(),
  fieldsFromLinkedIn: vi.fn(),
  withBio: vi.fn(async (lead) => lead),
}));

import { generateJson } from "@/lib/ai/deepseek";
import { prepareCompany, searchWebsite } from "@/lib/companies/ensure";
import { listCompaniesByName } from "@/lib/supabase/companies";
import { createLead } from "@/lib/supabase/leads";
import { DataError } from "@/lib/supabase/pg-errors";

import { fieldsFromDomain, fieldsFromLinkedIn } from "./add-service";
import { addTypedLead } from "./manual-add";
import type { LeadCreateInput } from "./schema";

const TYPED: LeadCreateInput = {
  full_name: "Jane Doe",
  email: null,
  phone: null,
  linkedin_url: null,
  company: "Apex",
  job_title: null,
  location: null,
  priority: null,
  list_ids: ["5f1f1f1f-1111-4111-8111-111111111111"],
};
const found = {
  full_name: "Jane Doe",
  email: "jane@apex.com",
  linkedin_url: null,
  company: "Apex",
  job_title: "Engineer",
  location: null,
};
const company = (list_ids: string[]) =>
  [{ name: "Apex", website: "https://apex.com", list_ids }] as never;
const searchFinds = (website: string, reason = "confirmed") =>
  vi.mocked(searchWebsite).mockResolvedValue({ website, reason });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listCompaniesByName).mockResolvedValue(company([]));
  vi.mocked(fieldsFromDomain).mockResolvedValue(found);
  vi.mocked(fieldsFromLinkedIn).mockResolvedValue(found);
  searchFinds("https://apex.com");
  vi.mocked(generateJson).mockResolvedValue({ works_there: true });
});

describe("addTypedLead", () => {
  it("looks up no email at a website a search does not confirm", async () => {
    searchFinds("https://elsewhere.com");

    await expect(addTypedLead(TYPED)).resolves.toMatchObject({
      lead: { email: null },
    });
    expect(fieldsFromDomain).not.toHaveBeenCalled();
  });

  it("does not trust a suggested website on a listed company", async () => {
    vi.mocked(listCompaniesByName).mockResolvedValue(company(["list"]));
    searchFinds("https://apex.com", "well-known domain, checked");

    await expect(addTypedLead(TYPED)).resolves.toMatchObject({
      lead: { email: null },
    });
    expect(fieldsFromDomain).not.toHaveBeenCalled();
  });

  it("researches a typed profile with no company", async () => {
    await expect(
      addTypedLead({
        ...TYPED,
        company: null,
        linkedin_url: "https://www.linkedin.com/in/janedoe",
      }),
    ).resolves.toMatchObject({
      lead: { company: "Apex", email: "jane@apex.com" },
    });
    expect(prepareCompany).toHaveBeenCalledWith("Apex", expect.anything());
  });

  it("looks up no email when nothing shows the person works there", async () => {
    vi.mocked(generateJson).mockResolvedValue({ works_there: false });

    await expect(addTypedLead(TYPED)).resolves.toMatchObject({
      lead: { email: null },
    });
    expect(fieldsFromDomain).not.toHaveBeenCalled();
  });

  it("says so when the found address belongs to another contact", async () => {
    vi.mocked(createLead).mockRejectedValueOnce(
      new DataError("duplicate_email"),
    );

    const added = await addTypedLead(TYPED);

    expect(added.lead.email).toBeNull();
    expect(added.notice).toContain("jane@apex.com");
  });

  it("keeps the other details when one is unusable", async () => {
    vi.mocked(fieldsFromDomain).mockResolvedValue({
      ...found,
      linkedin_url: "not a url",
    });

    await expect(addTypedLead(TYPED)).resolves.toMatchObject({
      lead: { job_title: "Engineer", linkedin_url: null },
    });
  });

  it("searches for no one at a placeholder company", async () => {
    await addTypedLead({ ...TYPED, company: "Stealth" });

    expect(searchWebsite).not.toHaveBeenCalled();
    expect(fieldsFromDomain).not.toHaveBeenCalled();
  });

  it("researches the blanks at a confirmed domain", async () => {
    await expect(addTypedLead(TYPED)).resolves.toMatchObject({
      lead: { email: "jane@apex.com", job_title: "Engineer" },
    });
  });

  it("drops an address from another domain", async () => {
    vi.mocked(fieldsFromDomain).mockResolvedValue({
      ...found,
      email: "jane@other.com",
    });

    await expect(addTypedLead(TYPED)).resolves.toMatchObject({
      lead: { email: null },
    });
  });

  it("uses a typed profile as the identity", async () => {
    await addTypedLead({
      ...TYPED,
      linkedin_url: "https://www.linkedin.com/in/janedoe",
    });

    expect(fieldsFromLinkedIn).toHaveBeenCalledWith(
      "https://www.linkedin.com/in/janedoe",
      "Jane Doe",
      { email: true },
    );
    expect(fieldsFromDomain).not.toHaveBeenCalled();
  });

  it("researches nothing when nothing is blank", async () => {
    await addTypedLead({
      ...TYPED,
      email: "jane@apex.com",
      job_title: "Engineer",
      location: "Boston, MA",
      linkedin_url: "https://www.linkedin.com/in/janedoe",
    });

    expect(fieldsFromDomain).not.toHaveBeenCalled();
    expect(fieldsFromLinkedIn).not.toHaveBeenCalled();
  });
});
