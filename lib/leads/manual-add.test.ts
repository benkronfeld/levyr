import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/bio/service", () => ({
  websiteDomain: (url: string | null) =>
    url === null ? null : new URL(url).hostname,
  employerDomain: () => null,
}));
vi.mock("./person-bio", () => ({
  draftBio: vi.fn(async () => null),
  withBio: vi.fn(async (lead) => lead),
}));
vi.mock("@/lib/companies/ensure", () => ({
  isCompanyName: (name: string) => name !== "Stealth",
  prepareCompany: vi.fn(),
  searchWebsite: vi.fn(),
}));
vi.mock("@/lib/companies/from-email", () => ({
  companyFromEmail: vi.fn(async () => null),
}));
vi.mock("./work-email", () => ({
  companyDomain: vi.fn(),
  workEmail: vi.fn(),
}));
vi.mock("@/lib/supabase/leads", () => ({
  createLead: vi.fn(async (data) => data),
}));
vi.mock("@/lib/usage/context", () => ({
  withUsageFeature: (_feature: string, run: () => unknown) => run(),
}));
vi.mock("./add-service", () => ({
  fieldsFromDomain: vi.fn(),
  fieldsFromLinkedIn: vi.fn(),
}));

import { createLead } from "@/lib/supabase/leads";
import { DataError } from "@/lib/supabase/pg-errors";

import { fieldsFromDomain, fieldsFromLinkedIn } from "./add-service";
import { addTypedLead } from "./manual-add";
import type { LeadCreateInput } from "./schema";
import { companyDomain, workEmail } from "./work-email";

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
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(companyDomain).mockResolvedValue("apex.com");
  vi.mocked(workEmail).mockResolvedValue(null);
  vi.mocked(fieldsFromDomain).mockResolvedValue(found);
  vi.mocked(fieldsFromLinkedIn).mockResolvedValue(found);
});

describe("addTypedLead", () => {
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

    expect(companyDomain).not.toHaveBeenCalled();
    expect(workEmail).not.toHaveBeenCalled();
  });

  it("researches the blanks at the company domain", async () => {
    await expect(addTypedLead(TYPED)).resolves.toMatchObject({
      lead: { email: "jane@apex.com", job_title: "Engineer" },
    });
  });

  it("looks for the address at the company when research has none", async () => {
    vi.mocked(fieldsFromDomain).mockResolvedValue({ ...found, email: null });
    vi.mocked(workEmail).mockResolvedValue("jane@apex.com");

    await expect(addTypedLead(TYPED)).resolves.toMatchObject({
      lead: { email: "jane@apex.com" },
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
