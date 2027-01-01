/**
 * API usage ledger shapes. Client-safe. No field here may carry free text:
 * prompts, names, addresses, search text, and email content are never recorded.
 */

export type UsageProvider =
  | "deepseek"
  | "tavily"
  | "wondev"
  /** Past rows only; nothing calls it now. */
  | "generect"
  | "hunter"
  /** A tool call from Ben's own plan over MCP; costs Levyr nothing. */
  | "claude_mcp"
  | "chatgpt_mcp"
  /** Reserved for the in-app engine on a ChatGPT plan. */
  | "chatgpt_plan";

export type UsageFeature =
  | "add_lead"
  | "linkedin_import"
  | "add_company"
  | "lead_bio"
  | "company_bio"
  | "company_logo"
  | "autofill"
  | "chatbox"
  | "profile_summary"
  | "location"
  | "mcp"
  | "unattributed";

/** `not_found` is a successful request that returned no answer. */
export type UsageOutcome = "ok" | "not_found" | "error";

export type SearchDepth = "basic" | "advanced";

/** What an adapter knows about one request it sent. */
export interface UsageEntry {
  provider: UsageProvider;
  outcome: UsageOutcome;
  /** The tool name, for MCP calls only. */
  tool?: string;
  /** The model id, for DeepSeek only. */
  model?: string | null;
  /** All input tokens, including the cached ones. */
  inputTokens?: number;
  cachedInputTokens?: number;
  outputTokens?: number;
  /** Tavily credits billed. */
  credits?: number;
  searchDepth?: SearchDepth | null;
  /** DeepSeek gave up waiting, so the request may be billed with no counts. */
  interrupted?: boolean;
  /** What the provider says the request cost, for won.dev. */
  costUsd?: number;
}

/** One ledger row. `costUsd` is the list price, before any free tier. */
export interface UsageRecord {
  provider: UsageProvider;
  feature: UsageFeature;
  outcome: UsageOutcome;
  model: string | null;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  credits: number;
  searchDepth: SearchDepth | null;
  costUsd: number;
  tool?: string;
}

export type UsageBucket = "day" | "week" | "month";

/** One (bucket, provider, feature) group. `costUsd` is net of the free tier. */
export interface UsageSummaryRow {
  /** First day of the bucket, `YYYY-MM-DD`, in the Settings timezone. */
  bucket: string;
  provider: UsageProvider;
  feature: UsageFeature;
  calls: number;
  okCalls: number;
  notFoundCalls: number;
  errorCalls: number;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  credits: number;
  basicSearches: number;
  advancedSearches: number;
  costUsd: number;
}
