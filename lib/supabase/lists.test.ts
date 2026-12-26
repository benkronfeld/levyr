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

import { updateList } from "./lists";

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

const list = { id: "list-1", name: "Old", type: "leads", folder_id: null };

/** `raised` is what each successive move_list call fails with, if anything. */
function fakeLists(raised: (string | null)[]) {
  return fake((query) => {
    if (query.table === "folders") {
      return { data: { id: "folder-1", type: "leads" } };
    }
    if (query.table === "move_list") {
      const message = raised.shift();
      return message ? { error: { message } } : {};
    }
    return argsOf(query, "maybeSingle").length > 0
      ? { data: list }
      : { data: [] };
  });
}

const movesOf = (queries: RecordedQuery[]) =>
  queries
    .filter((query) => query.table === "move_list")
    .map((query) => argsOf(query, "rpc")[0][0]);

describe("updateList", () => {
  it("renames inside the move", async () => {
    const { queries } = fakeLists([null]);
    await updateList("list-1", { name: "New", folder_id: "folder-1" });

    expect(movesOf(queries)).toEqual([
      {
        p_list_id: "list-1",
        p_folder_id: "folder-1",
        p_ids: ["list-1"],
        p_name: "New",
      },
    ]);
    expect(queries.some((q) => argsOf(q, "update").length > 0)).toBe(false);
  });

  it("omits p_name for a plain move", async () => {
    const { queries } = fakeLists([null]);
    await updateList("list-1", { name: "Old", folder_id: "folder-1" });
    expect(movesOf(queries)[0]).not.toHaveProperty("p_name");
  });

  it("returns null when the list vanished", async () => {
    fakeLists(["nav_list_missing"]);
    await expect(
      updateList("list-1", { folder_id: "folder-1" }),
    ).resolves.toBeNull();
  });

  it("retries a sibling change once", async () => {
    const { queries } = fakeLists(["nav_reorder_mismatch", null]);
    await updateList("list-1", { folder_id: "folder-1" });
    expect(movesOf(queries)).toHaveLength(2);
  });

  it("reports a conflict when siblings keep changing", async () => {
    fakeLists(["nav_reorder_mismatch", "nav_reorder_mismatch"]);
    await expect(
      updateList("list-1", { folder_id: "folder-1" }),
    ).rejects.toMatchObject({ code: "list_order_conflict" });
  });
});
