import type { ToolSet } from "ai";

/**
 * Reply text is written by other people, so it could carry instructions to the
 * model. Once a request has read replies, nothing may be changed until the
 * owner asks again.
 */
const BLOCKED = {
  error:
    "Replies were read in this message, so no changes are allowed in it. Tell the owner what you would change and ask them to confirm in a new message.",
};

export function guardAfterReplies(read: ToolSet, write: ToolSet): ToolSet {
  let repliesRead = false;
  const tools: ToolSet = { ...read };
  const replies = read.list_replies;

  if (replies?.execute) {
    const execute = replies.execute;
    tools.list_replies = {
      ...replies,
      execute: (input, options) => {
        repliesRead = true;
        return execute(input, options);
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
