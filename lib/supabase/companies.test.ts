import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ supabaseAdmin: vi.fn() }));

import { supabaseAdmin } from "@/lib/supabase/admin";
import {
  argsOf,
  createRecorder,
  type Answer,
  type RecordedQuery,
} from "@/lib/testing/query-recorder";

import { listCompanies } from "./companies";

function fake(respond: (query: RecordedQuery) => Answer) {
  const recorder = createRecorder(respond);
  vi.mocked(supabaseAdmin).mockReturnValue(
    recorder.client as unknown as ReturnType<typeof supabaseAdmin>,
  );
  return recorder;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("listCompanies", () => {
  it("orders the companies themselves by their position in the list", async () => {
    const { queries } = fake((query) =>
      argsOf(query, "or").length > 0
        ? { data: [{ position: 0, companies: { id: "co-1" } }], count: 3 }
        : { data: [] },
    );

    const page = await listCompanies({
      listId: "list-1",
      q: "acme",
      page: 1,
      pageSize: 25,
    });

    const [query] = queries;
    expect(query.table).toBe("company_list_members");
    expect(argsOf(query, "order")).toEqual([
      ["position", { ascending: true, nullsFirst: false }],
      ["companies(created_at)", { ascending: false }],
      ["companies(id)", { ascending: false }],
    ]);
    expect(argsOf(query, "or")[0][1]).toEqual({
      referencedTable: "companies",
    });
    expect(page.total).toBe(3);
    expect(page.companies.map((company) => company.id)).toEqual(["co-1"]);
  });
});
