import { beforeEach, describe, expect, it, vi } from "vitest";

// The service imports server-only repositories; they are mocked below.
vi.mock("server-only", () => ({}));

vi.mock("@/lib/supabase/leads", () => ({ createLead: vi.fn() }));
vi.mock("@/lib/supabase/companies", () => ({
  addCompanyTag: vi.fn(),
  createCompany: vi.fn(),
}));
vi.mock("@/lib/supabase/lists", () => ({ getList: vi.fn() }));
vi.mock("@/lib/supabase/tags", () => ({ createOrGetTag: vi.fn() }));

import { createOrGetTag } from "@/lib/supabase/tags";
import { createLead } from "@/lib/supabase/leads";
import { getList } from "@/lib/supabase/lists";

import { applyCompanyTags, importCsvRows } from "./csv-service";

const LIST_ID = "00000000-0000-4000-8000-000000000001";

const INPUT = {
  kind: "leads" as const,
  listId: LIST_ID,
  headers: ["Name", "Email"],
  mapping: { full_name: 0, email: 1 },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getList).mockResolvedValue({
    id: LIST_ID,
    type: "leads",
  } as unknown as Awaited<ReturnType<typeof getList>>);
  vi.mocked(createLead).mockResolvedValue(
    {} as Awaited<ReturnType<typeof createLead>>,
  );
});

describe("importCsvRows", () => {
  it("skips duplicate emails within one file before they can race", async () => {
    const summary = await importCsvRows({
      ...INPUT,
      rows: [
        ["Jane Doe", "jane@example.com"],
        ["Jane Again", "JANE@example.com"],
      ],
    });

    expect(summary).toMatchObject({ imported: 1, skipped: 1, failed: 0 });
    expect(createLead).toHaveBeenCalledTimes(1);
  });

  it("retries a same-batch duplicate when the first row fails", async () => {
    vi.mocked(createLead)
      .mockRejectedValueOnce(new Error("transient"))
      .mockResolvedValueOnce(
        {} as Awaited<ReturnType<typeof createLead>>,
      );

    const summary = await importCsvRows({
      ...INPUT,
      rows: [
        ["Jane Doe", "jane@example.com"],
        ["Jane Again", "jane@example.com"],
      ],
    });

    expect(summary).toMatchObject({ imported: 1, skipped: 0, failed: 1 });
    expect(createLead).toHaveBeenCalledTimes(2);
  });

  it("drops a link that is not a profile and keeps the person", async () => {
    const summary = await importCsvRows({
      ...INPUT,
      headers: ["Name", "Email", "LinkedIn"],
      mapping: { full_name: 0, email: 1, linkedin_url: 2 },
      rows: [["Jane Doe", "jane@example.com", "https://janedoe.dev"]],
    });

    expect(summary).toMatchObject({ imported: 1, failed: 0 });
    expect(createLead).toHaveBeenCalledWith(
      expect.objectContaining({ linkedin_url: null }),
      { skipListCheck: true, locationResolved: true },
    );
  });

  it("imports distinct emails", async () => {
    vi.mocked(createLead).mockResolvedValue({ id: "new-id" } as Awaited<
      ReturnType<typeof createLead>
    >);

    const summary = await importCsvRows({
      ...INPUT,
      rows: [
        ["Jane Doe", "jane@example.com"],
        ["John Doe", "john@example.com"],
      ],
    });

    expect(summary).toMatchObject({ imported: 2, skipped: 0, failed: 0 });
    expect(summary.created_ids).toEqual(["new-id", "new-id"]);
    expect(createLead).toHaveBeenCalledTimes(2);
    expect(createLead).toHaveBeenCalledWith(expect.anything(), {
      skipListCheck: true,
      locationResolved: true,
    });
  });
});

describe("applyCompanyTags", () => {
  it("splits the Add company form's tags on commas", async () => {
    vi.mocked(createOrGetTag).mockClear();
    vi.mocked(createOrGetTag).mockResolvedValue({
      tag: { id: "t" },
    } as Awaited<ReturnType<typeof createOrGetTag>>);
    await applyCompanyTags("company", "SaaS, Fintech", ",");
    expect(vi.mocked(createOrGetTag).mock.calls).toEqual([
      ["SaaS"],
      ["Fintech"],
    ]);
  });
});
