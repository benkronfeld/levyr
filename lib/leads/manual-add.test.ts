import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/companies/ensure", () => ({ prepareTypedCompany: vi.fn() }));
vi.mock("@/lib/supabase/leads", () => ({
  createLead: vi.fn(async (data) => data),
}));

import { prepareTypedCompany } from "@/lib/companies/ensure";

import { addTypedLead } from "./manual-add";
import { leadManualSchema } from "./schema";

const TYPED = leadManualSchema.parse({
  full_name: "Jane Doe",
  company: "Apex",
  list_ids: ["5f1f1f1f-1111-4111-8111-111111111111"],
});

beforeEach(() => vi.clearAllMocks());

describe("addTypedLead", () => {
  it("leaves every blank field blank", async () => {
    await expect(addTypedLead(TYPED)).resolves.toMatchObject({
      email: null,
      job_title: null,
      location: null,
      linkedin_url: null,
      phone: null,
      priority: null,
    });
  });

  it("builds the company's record", async () => {
    await addTypedLead(TYPED);

    expect(prepareTypedCompany).toHaveBeenCalledWith("Apex");
  });

  it("needs a company", () => {
    const parsed = leadManualSchema.safeParse({ ...TYPED, company: "" });

    expect(parsed.success).toBe(false);
  });
});
