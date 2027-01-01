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
      query.table === "company_list_members" &&
      argsOf(query, "eq")[0]?.[0] === "list_id"
        ? {
            data: [
              { position: 0, companies: { id: "co-1", name: "Acme" } },
              { position: 1, companies: { id: "co-2", name: "Beta" } },
            ],
          }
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
    // Matched here, not by the database: the whole list is read.
    expect(argsOf(query, "or")).toEqual([]);
    expect(page.total).toBe(1);
    expect(page.companies.map((company) => company.id)).toEqual(["co-1"]);
  });
});
