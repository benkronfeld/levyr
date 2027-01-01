/**
 * Ties each prepared change to the line that describes it, so that after
 * Approve only what worked is listed as done. Client-safe.
 */

import type { ToolSet } from "ai";

import type { ActionLog } from "./actions";
import type { ChatOp } from "./ops";

/**
 * Numbers the ops behind each line of the log. The changing tools run one at a
 * time, so one call's ops are never counted under another's line.
 */
export function groupChanges(
  tools: ToolSet,
  log: ActionLog,
  ops: ChatOp[],
): ToolSet {
  log.onDid = () => {
    const group = log.actions.length - 1;
    for (const op of ops) op.group ??= group;
  };

  let queue: Promise<unknown> = Promise.resolve();
  return Object.fromEntries(
    Object.entries(tools).map(([name, definition]) => {
      const execute = definition.execute;
      if (!execute) return [name, definition];
      return [
        name,
        {
          ...definition,
          execute: (...args: Parameters<typeof execute>) => {
            const run = queue.then(() => execute(...args));
            queue = run.catch(() => {});
            return run;
          },
        },
      ];
    }),
  ) as ToolSet;
}

/** The lines to show as done, and the ones that did not fully happen. */
export function settleChanges(
  done: readonly string[],
  steps: readonly string[],
  ops: readonly ChatOp[],
  failed: readonly ChatOp[],
): { actions: string[]; failures: string[] } {
  const actions: string[] = [];
  const failures: string[] = [];
  steps.forEach((step, group) => {
    const bad = failed.filter((op) => op.group === group).length;
    if (bad === 0) actions.push(done[group] ?? step);
    else {
      const all = ops.filter((op) => op.group === group).length;
      failures.push(`${bad === all ? "Failed" : "Partly failed"}: ${step}`);
    }
  });
  // A failure tied to no line must still be reported.
  if (failures.length === 0 && failed.length > 0) {
    failures.push(`${failed.length} of these changes failed`);
  }
  return { actions, failures };
}
