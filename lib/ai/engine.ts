import "server-only";

/**
 * The server-side engine behind every in-app AI call, so a provider is one swap
 * here (M18). DeepSeek is the interim adapter; Claude and ChatGPT connect
 * through MCP instead.
 */
export {
  AiProviderError,
  type AiErrorKind,
  generateJson,
  generatePlainText,
  generateWithTools,
  isDeepseekConfigured as isAiConfigured,
} from "./deepseek";
