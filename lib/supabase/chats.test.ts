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

import { saveExchange } from "./chats";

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

const input = { chatId: "chat-1", question: "q2", answer: "a2", actions: [] };

describe("saveExchange", () => {
  it("re-reads and appends again when another write got in first", async () => {
    let reads = 0;
    const { queries } = fake((query) => {
      if (argsOf(query, "update").length === 0) {
        reads += 1;
        return {
          data: {
            turns:
              reads === 1 ? [] : [{ role: "user", content: "other tab" }],
            updated_at: `v${reads}`,
          },
        };
      }
      return { data: reads === 1 ? null : { id: "chat-1", title: "t" } };
    });

    await expect(saveExchange(input)).resolves.toEqual({
      id: "chat-1",
      title: "t",
    });

    const writes = queries.filter((q) => argsOf(q, "update").length > 0);
    expect(writes.map((q) => argsOf(q, "eq")[1])).toEqual([
      ["updated_at", "v1"],
      ["updated_at", "v2"],
    ]);
    const saved = argsOf(writes[1], "update")[0][0] as {
      turns: { content: string }[];
    };
    expect(saved.turns.map((turn) => turn.content)).toEqual([
      "other tab",
      "q2",
      "a2",
    ]);
  });

  it("does not bring back a deleted chat", async () => {
    fake(() => ({ data: null }));
    await expect(saveExchange(input)).resolves.toBeNull();
  });
});
