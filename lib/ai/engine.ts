import "server-only";

/**
 * The server-side engine behind every in-app AI call, so a provider is one swap
 * here. The Dashboard chat, the demo and background work all use DeepSeek.
 */
export {
  AiProviderError,
  type AiErrorKind,
  generateJson,
  generatePlainText,
  generateWithTools,
  isDeepseekConfigured as isAiConfigured,
} from "./deepseek";
