/**
 * The follow-up questions shown in the chat box once a conversation starts. The
 * answering model appends them to its answer; they are split off before the
 * answer is shown or saved. Client-safe and pure.
 */

import { stripEmDashes } from "./punctuation";

export const CHAT_SUGGESTION_COUNT = 3;
/** Short enough for one line of the box. */
export const CHAT_SUGGESTION_MAX_CHARS = 45;

const MARKER = "[[NEXT]]";

/** Added to the instructions of the answering model. */
export const SUGGESTIONS_RULE = `- End every reply with a line holding only ${MARKER}, then ${CHAT_SUGGESTION_COUNT} lines, each a follow-up the owner could ask next about this conversation, in this order: a request, a question, a request. A request starts with a verb and has no question mark; a question ends with one. Each at most 8 words and ${CHAT_SUGGESTION_MAX_CHARS} characters. Suggest only what you can do here: never sending, replying, deleting, launching or finding new people. Each must be answerable from data saved in Levyr alone (contacts, companies, lists, signals, queue, replies, statistics), never from the web or outside knowledge such as job openings or hiring; a search for people or companies says it is within the owner's network, as in "Find founders in my network". This block is not part of the reply.`;

/** Requests the chat cannot carry out. */
const IMPOSSIBLE =
  /^(send|reply|respond|delete|remove|launch|resume|pause|connect|disconnect|unsubscribe|import)\b|\b(new|more) (leads|people)\b|\badd\b.*\blead\b|\bas (un)?read\b/i;
function cleanSuggestion(line: string): string {
  return stripEmDashes(line)
    .replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^["'“”]+|["'“”]+$/g, "")
    .trim();
}

/**
 * Separates the suggestion block from a model reply. `suggestions` holds only
 * the usable ones and is absent when there are none.
 */
export function splitSuggestions(reply: string): { answer: string; suggestions?: string[] } {
  const at = reply.lastIndexOf(MARKER);
  if (at === -1) {
    // A reply cut off by its length limit may end partway through the marker.
    return { answer: reply.replace(/\n\s*\[\[[A-Z]*\]?\s*$/, "").trim() };
  }

  const answer = reply.slice(0, at).trim();
  const suggestions = [
    ...new Set(
      reply
        .slice(at + MARKER.length)
        .split("\n")
        .map(cleanSuggestion)
        .filter(
          (line) =>
            line !== "" &&
            line.length <= CHAT_SUGGESTION_MAX_CHARS &&
            !IMPOSSIBLE.test(line),
        ),
    ),
  ].slice(0, CHAT_SUGGESTION_COUNT);

  return suggestions.length > 0 ? { answer, suggestions } : { answer };
}

const GENERAL = [
  "Show my signal stats",
  "List my saved contacts",
  "Who should I follow up with?",
  "How are my signals performing?",
  "Which replies are still unread?",
  "Which companies are in my network?",
];

/** Tried in order, first on the last question and then on its answer. */
const TOPICS: [RegExp, string[]][] = [
  [
    /\bdraft|^subject:/im,
    [
      "Make that draft shorter",
      "Make that draft warmer",
      "Suggest another subject line",
    ],
  ],
  [
    /\b(repl(y|ies|ied)|inbox|unread)\b/i,
    [
      "Draft an answer to the latest reply",
      "Which replies are still unread?",
      "List who has not replied yet",
    ],
  ],
  [
    /\b(signals?|sequences?|queued?|follow[- ]?ups?|bounced?|sent)\b/i,
    [
      "Show what is waiting in my queue",
      "Which signal gets the most replies?",
      "List who has not replied yet",
    ],
  ],
  [
    /\b(mentors?|founders?|contacts?|people|who)\b/i,
    [
      "Draft an email to the top match",
      "Who should I contact first?",
      "List the companies they work at",
    ],
  ],
  [
    /\b(compan(y|ies)|startups?|hiring)\b/i,
    [
      "Show who I know at these companies",
      "Which company should I try first?",
      "Draft an email to one of them",
      "Which companies are in my network?",
    ],
  ],
];

const isQuestion = (suggestion: string) => suggestion.endsWith("?");
/** The order the box cycles in: request, question, request. */
const QUESTION_SLOTS = [false, true, false];

/**
 * Exactly three follow-ups for a conversation: the model's own from its latest
 * answer, filled from the topic of the last exchange.
 */
export function nextSuggestions(
  turns: readonly {
    role: "user" | "assistant";
    content: string;
    suggestions?: string[];
  }[],
): string[] {
  const question = turns.findLast((turn) => turn.role === "user")?.content ?? "";
  const reply = turns.findLast((turn) => turn.role === "assistant");
  const topic =
    TOPICS.find(([pattern]) => pattern.test(question)) ??
    TOPICS.find(([pattern]) => pattern.test(reply?.content ?? ""));

  const asked = question.trim().toLowerCase();
  const fallback = [...(topic?.[1] ?? []), ...GENERAL].filter(
    (suggestion) => suggestion.toLowerCase() !== asked,
  );

  const candidates = [...new Set([...(reply?.suggestions ?? []), ...fallback])];
  return QUESTION_SLOTS.map((wantsQuestion) => {
    const at = candidates.findIndex((c) => isQuestion(c) === wantsQuestion);
    return candidates.splice(Math.max(at, 0), 1)[0];
  });
}
