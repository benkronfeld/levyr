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

import { reorderListMembers } from "./members-order";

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

describe("reorderListMembers", () => {
  it("reads members in the order the table shows them", async () => {
    const { queries } = fake((query) => {
      if (query.table === "lists") return { data: { type: "leads" } };
      return { data: [{ lead_id: "a" }, { lead_id: "b" }] };
    });

    await reorderListMembers("list-1", "b", { beforeId: "a" });

    const members = queries.find((q) => q.table === "lead_list_members")!;
    expect(argsOf(members, "order")).toEqual([
      ["position", { ascending: true, nullsFirst: false }],
      ["leads(created_at)", { ascending: false }],
      ["leads(id)", { ascending: false }],
    ]);
  });
});
