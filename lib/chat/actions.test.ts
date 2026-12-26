import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/companies", () => ({ addCompanyTag: vi.fn() }));
vi.mock("@/lib/supabase/leads", () => ({ updateLead: vi.fn() }));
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

import {
  listLists,
  removeListMember,
} from "@/lib/supabase/lists";

import { chatActions, textToHtml, type ActionLog } from "./actions";

const OPTIONS = { toolCallId: "1", messages: [], context: {} };
const ID = "11111111-1111-4111-8111-111111111111";
const log = (): ActionLog => ({ actions: [] });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(listLists).mockResolvedValue([
    { id: "list-1", name: "Founders" },
  ] as Awaited<ReturnType<typeof listLists>>);
});

describe("chat actions", () => {
  it("offers exactly these tools", () => {
    expect(Object.keys(chatActions(log())).sort()).toEqual([
      "create_list",
      "create_template",
      "organize_contacts",
      "pause_sequence",
      "tag_companies",
    ]);
  });

  it("can reach nothing that sends, launches, resumes, deletes, searches the web or adds people or companies", () => {
    const source = readFileSync(new URL("./actions.ts", import.meta.url), "utf8");
    expect(source).not.toMatch(
      /@\/lib\/(gmail|engine|inbox|providers)|launchSequence|resumeSequence|\bdelete[A-Z]|createLead|addLeadFromIdentifier|addCompanyFromWebsite|createCompany/,
    );
  });

  it("never removes from a list without adding to another", async () => {
    const changes = log();
    const result = await chatActions(changes).organize_contacts.execute!(
      { contact_ids: [ID], remove_from_list: "Founders" },
      OPTIONS,
    );

    expect(result).toHaveProperty("error");
    expect(removeListMember).not.toHaveBeenCalled();
  });

  it("records what it changed", async () => {
    const changes = log();
    await chatActions(changes).organize_contacts.execute!(
      { contact_ids: [ID], add_to_list: "Founders" },
      OPTIONS,
    );

    expect(changes.actions).toEqual(['Added 1 contact to "Founders"']);
  });

  it("escapes a drafted body", () => {
    expect(textToHtml("Hi <b>\nthere\n\nBye")).toBe(
      "<p>Hi &lt;b&gt;<br>there</p><p>Bye</p>",
    );
  });
});
