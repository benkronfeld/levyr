/**
 * Who an Inbox reply can go to. Pure and client-safe: the server builds the
 * options from the live thread, the composer shows them, and both resolve a
 * choice with the same function. The browser never supplies an address that is
 * sent to: it names a choice, and the server resolves it against the thread.
 *
 * Gmail's rules, applied to the anchor (the last human inbound message):
 *   - Reply goes to its sender (`Reply-To`, else `From`).
 *   - Reply all adds its other To addresses in To and its Cc addresses in Cc.
 *   - Our own mailbox addresses are excluded and duplicates removed.
 * The participants (anyone who can be replied to on their own) come from every
 * human message in the thread, and Reply all copies any of them the anchor
 * left out (Ben, 2027-01-01).
 */

import {
  anchorMessage,
  fallbackReplyRecipient,
  isAutoReplyMessage,
  isNonHumanReplySender,
  type ReplyThreadMessage,
} from "@/lib/inbox/reply";

export interface ReplyRecipient {
  name: string | null;
  /** Lowercased bare address. */
  email: string;
}

export interface ReplyRecipients {
  to: ReplyRecipient[];
  cc: ReplyRecipient[];
}

export interface ReplyOptions {
  reply: ReplyRecipients;
  replyAll: ReplyRecipients;
  /** Everyone else on the thread, the person Reply goes to first. */
  participants: ReplyRecipient[];
}

export type ReplyChoice =
  | { mode: "reply" }
  | { mode: "reply_all" }
  | { mode: "only"; email: string };

/** The addresses the composer showed, checked against the live thread. */
export interface ShownRecipients {
  to: string[];
  cc: string[];
}

/** No whitespace, separators, or brackets, so it is safe inside a header. */
const ADDRESS = /^[^\s@<>()[\],;:"\\]+@[^\s@<>()[\],;:"\\]+\.[^\s@<>()[\],;:"\\]+$/;

/**
 * Splits an address header into its mailboxes. Commas inside quoted names,
 * comments, and angle brackets do not split, and an address written inside a
 * quoted name is never read as the mailbox.
 */
export function parseAddressList(
  header: string | null | undefined,
): ReplyRecipient[] {
  if (typeof header !== "string") return [];

  const found: ReplyRecipient[] = [];
  let name = "";
  let address: string | null = null;
  let bare = "";
  let quoted = false;
  let comment = 0;
  let angle = false;

  const flush = () => {
    const email = (address ?? bare).trim().toLowerCase();
    if (ADDRESS.test(email)) {
      const label = address === null ? "" : name.trim();
      found.push({
        name: label === "" || label.startsWith("=?") ? null : label,
        email,
      });
    }
    name = "";
    bare = "";
    address = null;
  };

  for (let index = 0; index < header.length; index += 1) {
    const char = header[index];
    if (quoted) {
      if (char === "\\") {
        name += header[index + 1] ?? "";
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        name += char;
      }
    } else if (comment > 0) {
      if (char === "\\") index += 1;
      else if (char === "(") comment += 1;
      else if (char === ")") comment -= 1;
    } else if (angle) {
      if (char === ">") angle = false;
      else address = (address ?? "") + char;
    } else if (char === '"') {
      quoted = true;
    } else if (char === "(") {
      comment = 1;
    } else if (char === "<") {
      angle = true;
      address = "";
    } else if (char === "," || char === ";") {
      flush();
    } else if (char === ":") {
      // Group syntax (`Team: a@x.com, b@x.com;`): drop the group label.
      name = "";
      bare = "";
    } else {
      name += char;
      bare += char;
    }
  }
  flush();

  return found;
}

/** De-duplicates by address, keeping the first position and the first name. */
function unique(
  list: readonly ReplyRecipient[],
  excluded: ReadonlySet<string>,
): ReplyRecipient[] {
  const byEmail = new Map<string, ReplyRecipient>();
  for (const entry of list) {
    if (excluded.has(entry.email)) continue;
    if (isNonHumanReplySender({ from: entry.email })) continue;
    const known = byEmail.get(entry.email);
    if (known === undefined) byEmail.set(entry.email, { ...entry });
    else if (known.name === null) known.name = entry.name;
  }
  return [...byEmail.values()];
}

export function buildReplyOptions(input: {
  messages: readonly ReplyThreadMessage[];
  /** Our connected mailbox addresses. */
  ownAddresses: Iterable<string>;
  fallbackTo: string | null;
}): ReplyOptions | null {
  const own = new Set<string>();
  for (const address of input.ownAddresses) own.add(address.toLowerCase());
  // A send-as alias is not a connected mailbox, but it is still ours.
  for (const message of input.messages) {
    if (!message.isOwn) continue;
    for (const entry of parseAddressList(message.from)) own.add(entry.email);
  }

  const anchor = anchorMessage(input.messages);
  let sender: ReplyRecipient[] = [];
  if (anchor !== null) {
    sender = unique(parseAddressList(anchor.replyTo), own);
    if (sender.length === 0) {
      sender = unique(parseAddressList(anchor.from), own);
    }
  }
  if (sender.length === 0) {
    const fallback = fallbackReplyRecipient(input.fallbackTo);
    if (fallback !== null && ADDRESS.test(fallback)) {
      sender = [{ name: null, email: fallback }];
    }
  }
  if (sender.length === 0) return null;

  const everyone: ReplyRecipient[] = [];
  for (const message of input.messages) {
    if (isNonHumanReplySender(message) || isAutoReplyMessage(message)) continue;
    everyone.push(
      ...parseAddressList(message.from),
      ...parseAddressList(message.replyTo),
      ...parseAddressList(message.to),
      ...parseAddressList(message.cc),
    );
  }
  // A person's Reply-To replaces their From address: they are one participant.
  // Never an address the anchor answers or copies, or one they also wrote from
  // plainly. Automatic replies and no-reply addresses replace nothing.
  const replaced = new Set<string>();
  const kept = new Set<string>(
    [
      ...sender,
      ...parseAddressList(anchor?.to),
      ...parseAddressList(anchor?.cc),
    ].map((entry) => entry.email),
  );
  for (const message of input.messages) {
    if (message.isOwn) continue;
    if (isNonHumanReplySender(message) || isAutoReplyMessage(message)) continue;
    const replyTo = unique(parseAddressList(message.replyTo), own);
    for (const entry of parseAddressList(message.from)) {
      if (replyTo.length === 0) kept.add(entry.email);
      else if (!replyTo.some((other) => other.email === entry.email)) {
        replaced.add(entry.email);
      }
    }
  }
  for (const email of kept) replaced.delete(email);
  const participants = unique(
    [...sender, ...everyone],
    new Set([...own, ...replaced]),
  );

  // Names learned anywhere in the thread label the sender too.
  const named = (entry: ReplyRecipient): ReplyRecipient =>
    participants.find((other) => other.email === entry.email) ?? entry;
  const to = sender.map(named);
  // Reply all, as Gmail splits it: the anchor's To joins the sender in To and
  // its Cc stays in Cc. Anyone else on the thread is copied too.
  const toAll = unique(
    [...sender, ...parseAddressList(anchor?.to)],
    new Set([...own, ...replaced]),
  ).map(named);
  const cc = unique(
    [...parseAddressList(anchor?.cc), ...participants],
    new Set([...own, ...replaced, ...toAll.map((entry) => entry.email)]),
  ).map(named);

  return {
    reply: { to, cc: [] },
    replyAll: { to: toAll, cc },
    participants,
  };
}

/** Null when the chosen person is not on the thread. */
export function resolveReplyRecipients(
  options: ReplyOptions,
  choice: ReplyChoice,
): ReplyRecipients | null {
  if (choice.mode === "reply") return options.reply;
  if (choice.mode === "reply_all") return options.replyAll;

  const email = choice.email.trim().toLowerCase();
  const person = options.participants.find((entry) => entry.email === email);
  return person === undefined ? null : { to: [person], cc: [] };
}

/** True when the composer showed exactly the recipients the send would use. */
export function matchesShownRecipients(
  recipients: ReplyRecipients,
  shown: ShownRecipients,
): boolean {
  const key = (list: readonly string[]) =>
    list.map((email) => email.toLowerCase()).sort().join(",");
  return (
    key(recipients.to.map((entry) => entry.email)) === key(shown.to) &&
    key(recipients.cc.map((entry) => entry.email)) === key(shown.cc)
  );
}
