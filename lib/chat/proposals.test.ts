import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/companies", () => ({
  addCompanyTag: vi.fn(),
  getCompany: vi.fn(),
}));
vi.mock("@/lib/supabase/leads", () => ({
  getLead: vi.fn(),
  updateLead: vi.fn(),
}));
vi.mock("@/lib/supabase/lists", () => ({
  addListMember: vi.fn(),
  createList: vi.fn(),
  listLists: vi.fn(),
  removeListMember: vi.fn(),
}));
vi.mock("@/lib/supabase/sequences", () => ({
  listSequencesWithMetrics: vi.fn(),
  pauseSequence: vi.fn(),
}));
vi.mock("@/lib/supabase/tags", () => ({ createOrGetTag: vi.fn() }));
vi.mock("@/lib/supabase/templates", () => ({ createTemplate: vi.fn() }));

import { getLead } from "@/lib/supabase/leads";
import {
  addListMember,
  createList,
  listLists,
  removeListMember,
} from "@/lib/supabase/lists";
import { pauseSequence } from "@/lib/supabase/sequences";

import type { ChatOp } from "./ops";
import { applyChatOps, recordingStore } from "./proposals";

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(listLists).mockResolvedValue([]);
  vi.mocked(getLead).mockResolvedValue({} as never);
  vi.mocked(createList).mockResolvedValue({ id: "real" } as never);
});

describe("chat proposals", () => {
  it("records changes without writing, then applies them on approval", async () => {
    const ops: ChatOp[] = [];
    const store = recordingStore(ops);
    await store.createList({ name: "Mentors", type: "leads" });
    const [list] = await store.listLists("leads");
    await store.addListMember(list!.id, "lead");

    expect(createList).not.toHaveBeenCalled();
    expect(addListMember).not.toHaveBeenCalled();

    expect(await applyChatOps(ops)).toEqual([]);
    // The placeholder id is swapped for the created list's.
    expect(addListMember).toHaveBeenCalledWith("real", "lead");
  });

  it("keeps a contact in its list when moving them fails", async () => {
    vi.mocked(addListMember).mockRejectedValue(new Error("list_not_found"));
    const failed = await applyChatOps([
      { op: "add_member", list_id: "gone", lead_id: "lead" },
      { op: "remove_member", list_id: "old", lead_id: "lead" },
    ]);
    // Both halves, so the move reads as failed and not partly failed.
    expect(failed).toHaveLength(2);
    expect(removeListMember).not.toHaveBeenCalled();
  });

  it("still makes a second move whose own add worked", async () => {
    vi.mocked(addListMember).mockRejectedValueOnce(new Error("gone"));
    await applyChatOps([
      { op: "add_member", list_id: "gone", lead_id: "lead", group: 0 },
      { op: "remove_member", list_id: "a", lead_id: "lead", group: 0 },
      { op: "add_member", list_id: "c", lead_id: "lead", group: 1 },
      { op: "remove_member", list_id: "a", lead_id: "lead", group: 1 },
    ]);
    expect(removeListMember).toHaveBeenCalledTimes(1);
  });

  it("counts pausing a signal that is gone as failed", async () => {
    vi.mocked(pauseSequence).mockResolvedValueOnce(null);
    const failed = await applyChatOps([{ op: "pause_sequence", id: "gone" }]);
    expect(failed).toHaveLength(1);
  });

  it("counts a change that fails and carries on", async () => {
    vi.mocked(createList).mockRejectedValue(new Error("no"));
    const failed = await applyChatOps([
      { op: "create_list", id: "a", name: "x", type: "leads" },
      { op: "add_member", list_id: "b", lead_id: "lead" },
    ]);
    expect(failed).toHaveLength(1);
    expect(addListMember).toHaveBeenCalledWith("b", "lead");
  });
});
