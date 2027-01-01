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

import { listLeads, listLeadsByIds } from "./leads";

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

describe("listLeads", () => {
  it("orders the leads themselves by their position in the list", async () => {
    const { queries } = fake((query) => {
      if (query.table === "leads") return { data: [{ id: "lead-1" }] };
      return argsOf(query, "eq")[0]?.[0] === "list_id"
        ? {
            data: [
              { position: 0, leads: { id: "lead-1", full_name: "Jane" } },
              { position: 1, leads: { id: "lead-2", full_name: "Omar" } },
            ],
          }
        : { data: [] };
    });

    const page = await listLeads({
      listId: "list-1",
      q: "jane",
      page: 1,
      pageSize: 25,
    });

    const [query] = queries;
    expect(query.table).toBe("lead_list_members");
    expect(argsOf(query, "eq")).toEqual([["list_id", "list-1"]]);
    expect(argsOf(query, "order")).toEqual([
      ["position", { ascending: true, nullsFirst: false }],
      ["leads(created_at)", { ascending: false }],
      ["leads(id)", { ascending: false }],
    ]);
    // Matched here, not by the database: the whole list is read.
    expect(argsOf(query, "or")).toEqual([]);
    expect(page.total).toBe(1);
    expect(page.leads.map((lead) => lead.id)).toEqual(["lead-1"]);
  });
});

describe("listLeadsByIds", () => {
  it("hydrates memberships and enrollments in batches of 100", async () => {
    const ids = Array.from({ length: 150 }, (_, index) => `lead-${index}`);
    const { queries } = fake((query) =>
      query.table === "leads"
        ? {
            data: (argsOf(query, "in")[0][1] as string[]).map((id) => ({ id })),
          }
        : { data: [] },
    );

    await listLeadsByIds(ids);

    for (const table of ["lead_list_members", "enrollments"]) {
      const sizes = queries
        .filter((query) => query.table === table)
        .map((query) => (argsOf(query, "in")[0][1] as string[]).length);
      expect(sizes).toEqual([100, 50]);
    }
  });
});
