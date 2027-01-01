import type { ToolSet } from "ai";

/**
 * Reply text is written by other people, so it could carry instructions to the
 * model. Once a request has read a reply, nothing may be changed until the
 * owner asks again.
 */
const BLOCKED = {
  error:
    "Replies were read in this message, so no changes are allowed in it. Tell the owner what you would change and ask them to confirm in a new message.",
};

/** True for a reply search with no rows. The MCP reply lock shares this rule. */
export function foundNone(result: unknown): boolean {
  return (
    typeof result === "object" &&
    result !== null &&
    "total" in result &&
    result.total === 0
  );
}

export function guardAfterReplies(read: ToolSet, write: ToolSet): ToolSet {
  let repliesRead = false;
  const tools: ToolSet = { ...read };
  const replies = read.list_replies;

  if (replies?.execute) {
    const execute = replies.execute;
    tools.list_replies = {
      ...replies,
      execute: async (input, options) => {
        const result: unknown = await execute(input, options);
        // An empty list carries no one else's text.
        if (!foundNone(result)) repliesRead = true;
        return result;
      },
    } as ToolSet[string];
  }

  for (const [name, action] of Object.entries(write)) {
    const execute = action.execute;
    tools[name] = execute
      ? ({
          ...action,
          execute: (input, options) =>
            repliesRead ? BLOCKED : execute(input, options),
        } as ToolSet[string])
      : action;
  }

  return tools;
}
