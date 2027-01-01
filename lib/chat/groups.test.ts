import type { ToolSet } from "ai";
import { describe, expect, it } from "vitest";

import type { ActionLog } from "./actions";
import { groupChanges, settleChanges } from "./groups";
import type { ChatOp } from "./ops";

describe("chat change groups", () => {
  it("numbers each call's ops, even when calls overlap", async () => {
    const ops: ChatOp[] = [];
    const log: ActionLog = { actions: [], plan: [] };
    const change = (id: string) => async () => {
      await Promise.resolve();
      ops.push({ op: "pause_sequence", id });
      log.actions.push(id);
      log.onDid?.();
    };
    const tools = groupChanges(
      {
        a: { execute: change("a") },
        b: { execute: change("b") },
      } as unknown as ToolSet,
      log,
      ops,
    );
    await Promise.all(
      ["a", "b"].map((name) => tools[name]!.execute!({}, {} as never)),
    );
    expect(ops.map((op) => op.group)).toEqual([0, 1]);
  });

  it("lists only what worked as done", () => {
    const ops: ChatOp[] = [
      { op: "pause_sequence", id: "x", group: 0 },
      { op: "pause_sequence", id: "y", group: 1 },
    ];
    expect(
      settleChanges(["Paused x", "Paused y"], ["Pause x", "Pause y"], ops, [
        ops[1]!,
      ]),
    ).toEqual({ actions: ["Paused x"], failures: ["Failed: Pause y"] });
  });
});
