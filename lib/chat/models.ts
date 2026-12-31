/**
 * The chatbox's model and the hand-off to Claude.
 * Pure and client-safe: the browser builds the link so the new tab is opened
 * by the click itself and is not popup-blocked.
 */

import type { ConnectionsResponse, McpProvider } from "@/lib/mcp/types";

/** `demo` is the public demo's own AI. The app has Claude alone. */
export type ModelChoice = "demo" | McpProvider;

/** Chosen in Settings > Connections. The first is the default. */
export const CLAUDE_MODELS = [
  { id: "claude-sonnet-5-6", label: "Claude Sonnet 5.6" },
  { id: "claude-opus-5-6", label: "Claude Opus 5.6" },
  { id: "claude-fable-5-2", label: "Claude Fable 5.2" },
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5" },
] as const;

const MODEL_KEY = "levyr-claude-model";

/** A known model id, or the default. */
export function parseClaudeModel(value: string | null): string {
  return (
    CLAUDE_MODELS.find((model) => model.id === value)?.id ?? CLAUDE_MODELS[0].id
  );
}

/** Kept in this browser, where the link to Claude is built. */
export function readClaudeModel(): string {
  try {
    return parseClaudeModel(localStorage.getItem(MODEL_KEY));
  } catch {
    return parseClaudeModel(null);
  }
}

export function saveClaudeModel(id: string): void {
  try {
    localStorage.setItem(MODEL_KEY, id);
  } catch {
    // Storage is blocked: the default is used.
  }
}

export const CLIENT_NAMES: Record<McpProvider, string> = {
  claude: "Claude",
};

const NEW_CHAT_URLS: Record<McpProvider, string> = {
  claude: "https://claude.ai/new",
};

/** Longer addresses are not reliably accepted. */
export const HANDOFF_MAX_URL_CHARS = 8_000;

/** Claude fills the connector's name and address in from the link. */
export function connectUrl(address: string): string {
  const query = new URLSearchParams({
    modal: "add-custom-connector",
    connectorName: "Levyr",
    connectorUrl: address,
  });
  return `https://claude.ai/customize/connectors?${query}`;
}

/**
 * The address of a new chat with the request filled in. A request too long for
 * an address is left out whole, never cut: half an instruction could make the
 * model do something else.
 */
export function handOffUrl(
  provider: McpProvider,
  request: string,
  model: string,
): { url: string; prefilled: boolean } {
  // Claude does not document `model`; it may keep its own choice.
  const base = `${NEW_CHAT_URLS[provider]}?model=${encodeURIComponent(model)}`;
  // A lone surrogate would make encodeURIComponent throw.
  const url = `${base}&q=${encodeURIComponent(request.toWellFormed())}`;
  return url.length <= HANDOFF_MAX_URL_CHARS
    ? { url, prefilled: true }
    : { url: base, prefilled: false };
}

export function handOffNote(
  provider: McpProvider,
  { prefilled, copied }: { prefilled: boolean; copied: boolean },
): string {
  const client = CLIENT_NAMES[provider];
  if (prefilled) {
    return copied
      ? `Opened ${client} with your request. It is also copied.`
      : `Opened ${client} with your request.`;
  }
  return copied
    ? `Opened ${client}. The request is too long to fill in, so paste it there.`
    : `Opened ${client}. The request is too long to fill in and could not be copied. Copy it from the box.`;
}

/**
 * What a request with this choice does: `demo` answers in the chat, and
 * `failed` means connections cannot be made or read.
 */
export type ChoiceState =
  | "demo"
  | "checking"
  | "failed"
  | "connected"
  | "unconnected";

export function choiceState(
  choice: ModelChoice,
  data: Pick<ConnectionsResponse, "configured" | "connections"> | null,
  sample: boolean,
): ChoiceState {
  if (sample || choice === "demo") return "demo";
  if (data === null) return "checking";
  if (!data.configured) return "failed";
  return data.connections.some((c) => c.provider === choice && c.connected)
    ? "connected"
    : "unconnected";
}

const TOOL_LABELS: Record<string, string> = {
  search_contacts: "Searched contacts",
  research_contact: "Researched a contact",
  search_companies: "Searched companies",
  list_lists: "Looked at lists",
  get_queue: "Looked at the send queue",
  list_sequences: "Looked at signals",
  list_replies: "Read replies",
  get_stats: "Looked at stats",
  create_list: "Created a list",
  organize_contacts: "Organized contacts",
  tag_companies: "Tagged companies",
  create_template: "Saved a template",
  pause_sequence: "Paused a signal",
};

/** A tool in plain words; an unknown one is shown by its own name. */
export function toolLabel(tool: string): string {
  return TOOL_LABELS[tool] ?? tool.replaceAll("_", " ");
}
