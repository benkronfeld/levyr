import type { ToolSet } from "ai";
import { describe, expect, it, vi } from "vitest";

import { guardAfterReplies } from "./reply-guard";

const stub = (execute: () => unknown) => ({ execute }) as unknown as ToolSet[string];
const run = (tools: ToolSet, name: string) =>
  tools[name].execute!({}, {} as never);

describe("guardAfterReplies", () => {
  it("allows changes until replies have been read, then refuses them", async () => {
    const change = vi.fn(() => "changed");
    const tools = guardAfterReplies(
      { list_replies: stub(() => "replies"), search_contacts: stub(() => "found") },
      { pause_sequence: stub(change) },
    );

    await run(tools, "search_contacts");
    expect(await run(tools, "pause_sequence")).toBe("changed");

    expect(await run(tools, "list_replies")).toBe("replies");
    expect(await run(tools, "pause_sequence")).toHaveProperty("error");
    expect(change).toHaveBeenCalledTimes(1);
  });

  it("still allows changes when there were no replies", async () => {
    const tools = guardAfterReplies(
      { list_replies: stub(() => ({ total: 0, replies: [] })) },
      { create_template: stub(() => "saved") },
    );

    await run(tools, "list_replies");
    expect(await run(tools, "create_template")).toBe("saved");
  });

  it("starts fresh for the next request", async () => {
    const tools = guardAfterReplies({}, { create_list: stub(() => "made") });

    expect(await run(tools, "create_list")).toBe("made");
  });
});
