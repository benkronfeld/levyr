import "server-only";

import { setDefaultResultOrder } from "node:dns";

import { createDeepSeek } from "@ai-sdk/deepseek";
import {
  APICallError,
  JSONParseError,
  NoOutputGeneratedError,
  Output,
  TypeValidationError,
  generateText,
  isStepCount,
  type LanguageModelUsage,
  type ModelMessage,
  type ToolSet,
} from "ai";
import type { z } from "zod";

import { stopIfCancelled } from "@/lib/progress/limit";
import { env, optionalEnv } from "@/lib/env";
import { recordUsage } from "@/lib/usage/record";
import type { UsageOutcome } from "@/lib/usage/types";

export type AiErrorKind =
  | "unavailable"
  | "network"
  | "rate_limited"
  | "auth"
  | "timeout"
  | "invalid_response";

/** A DeepSeek call failed. Callers choose whether to degrade or surface it. */
export class AiProviderError extends Error {
  readonly kind: AiErrorKind;
  readonly status: number | null;

  constructor(
    kind: AiErrorKind,
    message?: string,
    options: { status?: number | null; cause?: unknown } = {},
  ) {
    super(message ?? `DeepSeek request failed (${kind})`, { cause: options.cause });
    this.name = "AiProviderError";
    this.kind = kind;
    this.status = options.status ?? null;
  }
}

const DEFAULT_TIMEOUT_MS = 20_000;

/*
 * Some networks reset the TLS handshake on the IPv6 route to DeepSeek's CDN.
 * Node connects over IPv6 first and does not fall back after a reset, so this
 * server process tries IPv4 first.
 */
setDefaultResultOrder("ipv4first");

/** True when the model id and key are configured. */
export function isDeepseekConfigured(): boolean {
  return (
    optionalEnv("DEEPSEEK_API_KEY") !== null &&
    optionalEnv("DEEPSEEK_MODEL") !== null
  );
}

type DeepSeekProvider = ReturnType<typeof createDeepSeek>;

let cachedProvider: DeepSeekProvider | null = null;

function model(): ReturnType<DeepSeekProvider> {
  cachedProvider ??= createDeepSeek({ apiKey: env.deepseekApiKey() });
  return cachedProvider(env.deepseekModel());
}

function statusOf(error: unknown): number | null {
  if (!APICallError.isInstance(error)) return null;
  return typeof error.statusCode === "number" ? error.statusCode : null;
}

/** A refused, reset or unresolved connection, as fetch or the SDK reports it. */
function isConnectionError(error: unknown): boolean {
  if (APICallError.isInstance(error)) return error.statusCode === undefined;
  return (
    error instanceof TypeError &&
    ["fetch failed", "terminated"].includes(error.message)
  );
}

function toAiError(error: unknown, timeoutSignal: AbortSignal): AiProviderError {
  if (error instanceof AiProviderError) return error;

  if (timeoutSignal.aborted) {
    return new AiProviderError("timeout", "DeepSeek request timed out", {
      cause: error,
    });
  }

  const status = statusOf(error);
  if (status === 401 || status === 403) {
    return new AiProviderError("auth", "DeepSeek rejected the API key", {
      status,
      cause: error,
    });
  }
  if (status === 429) {
    return new AiProviderError("rate_limited", "DeepSeek rate limit", {
      status,
      cause: error,
    });
  }
  if (status === 400 || status === 422) {
    return new AiProviderError("invalid_response", "DeepSeek rejected the request", {
      status,
      cause: error,
    });
  }
  if (status !== null && status >= 500) {
    return new AiProviderError("unavailable", "DeepSeek is unavailable", {
      status,
      cause: error,
    });
  }

  if (
    NoOutputGeneratedError.isInstance(error) ||
    TypeValidationError.isInstance(error) ||
    JSONParseError.isInstance(error)
  ) {
    return new AiProviderError(
      "invalid_response",
      "DeepSeek returned an unreadable response",
      { cause: error },
    );
  }

  if (error instanceof Error && error.name === "AbortError") {
    return new AiProviderError("timeout", "DeepSeek request was cancelled", {
      cause: error,
    });
  }

  // No HTTP status: the request never got an answer.
  if (isConnectionError(error)) {
    return new AiProviderError("network", "Could not connect to DeepSeek", {
      cause: error,
    });
  }

  return new AiProviderError("unavailable", "DeepSeek request failed", {
    cause: error,
  });
}

/** The token usage a thrown SDK error carries, e.g. an unparseable answer. */
function usageFromError(error: unknown): LanguageModelUsage | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  return (error as { usage?: LanguageModelUsage }).usage;
}

/** Ledger row for one request that was sent. Token counts only, never text. */
async function recordRequest(
  usage: LanguageModelUsage | undefined,
  outcome: UsageOutcome,
  interrupted = false,
): Promise<void> {
  await recordUsage({
    provider: "deepseek",
    outcome,
    model: env.deepseekModel(),
    // `inputTokens` is the total, cache reads included.
    inputTokens: usage?.inputTokens ?? 0,
    cachedInputTokens: usage?.inputTokenDetails?.cacheReadTokens ?? 0,
    outputTokens: usage?.outputTokens ?? 0,
    ...(interrupted ? { interrupted } : {}),
  });
}

/**
 * Asks the model for a JSON object matching `schema`. Uses AI SDK 7's typed
 * output; the SDK's own retries are disabled so one user action costs one call.
 */
export async function generateJson<T>(input: {
  schema: z.ZodType<T>;
  instructions: string;
  prompt: string;
  temperature?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<T> {
  const timeoutSignal = AbortSignal.timeout(
    input.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  );
  const abortSignal =
    input.signal === undefined
      ? timeoutSignal
      : AbortSignal.any([input.signal, timeoutSignal]);

  stopIfCancelled();
  let sent = false;
  let usage: LanguageModelUsage | undefined;
  let outcome: UsageOutcome = "error";

  try {
    const languageModel = model();
    sent = !abortSignal.aborted;
    const result = await generateText({
      model: languageModel,
      instructions: input.instructions,
      prompt: input.prompt,
      output: Output.object({ schema: input.schema }),
      temperature: input.temperature ?? 0,
      maxRetries: 0,
      abortSignal,
    });

    // Read before `output`, which throws when the answer is unusable.
    usage = result.usage;
    const value = input.schema.parse(result.output);
    outcome = "ok";
    return value;
  } catch (error) {
    usage ??= usageFromError(error);
    throw toAiError(error, timeoutSignal);
  } finally {
    if (sent) {
      const interrupted = outcome === "error" && abortSignal.aborted;
      await recordRequest(usage, outcome, interrupted);
    }
  }
}

const DEFAULT_MAX_STEPS = 6;
const DEFAULT_TOOLS_TIMEOUT_MS = 50_000;

/**
 * Answers a conversation with tool calling. Each model step is one paid request
 * and gets its own ledger row as it finishes, so a later failure keeps the
 * earlier ones. The last step may not call tools, so it ends in text.
 */
export async function generateWithTools(input: {
  instructions: string;
  messages: ModelMessage[];
  tools: ToolSet;
  maxSteps?: number;
  temperature?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  /** Turns reasoning off, so reasoning tokens cannot use up the output cap. */
  disableThinking?: boolean;
  /** Output token ceiling of each step. */
  maxOutputTokens?: number;
  /** A step whose instructions and messages are larger is never sent. */
  maxInputBytes?: number;
}): Promise<string> {
  const maxSteps = input.maxSteps ?? DEFAULT_MAX_STEPS;
  const timeoutSignal = AbortSignal.timeout(
    input.timeoutMs ?? DEFAULT_TOOLS_TIMEOUT_MS,
  );
  const abortSignal =
    input.signal === undefined
      ? timeoutSignal
      : AbortSignal.any([input.signal, timeoutSignal]);

  /** A request was sent and its step has not been recorded yet. */
  let pending = false;
  let pendingUsage: LanguageModelUsage | undefined;

  try {
    const result = await generateText({
      model: model(),
      instructions: input.instructions,
      messages: input.messages,
      tools: input.tools,
      stopWhen: isStepCount(maxSteps),
      prepareStep: ({ stepNumber, messages }) => {
        if (
          input.maxInputBytes !== undefined &&
          Buffer.byteLength(input.instructions + JSON.stringify(messages)) >
            input.maxInputBytes
        ) {
          throw new AiProviderError(
            "invalid_response",
            "The request grew past its size limit",
          );
        }
        return stepNumber >= maxSteps - 1 ? { toolChoice: "none" } : undefined;
      },
      maxOutputTokens: input.maxOutputTokens,
      providerOptions: input.disableThinking
        ? { deepseek: { thinking: { type: "disabled" } } }
        : undefined,
      temperature: input.temperature ?? 0,
      maxRetries: 0,
      abortSignal,
      onLanguageModelCallStart: () => {
        pending = !abortSignal.aborted;
        pendingUsage = undefined;
      },
      onLanguageModelCallEnd: (event) => {
        pendingUsage = event.usage;
      },
      onStepEnd: async (step) => {
        pending = false;
        await recordRequest(step.usage, "ok");
      },
    });

    if (result.text.trim() === "") {
      throw new AiProviderError(
        "invalid_response",
        "DeepSeek returned an empty answer",
      );
    }
    return result.text;
  } catch (error) {
    throw toAiError(error, timeoutSignal);
  } finally {
    if (pending) {
      await recordRequest(pendingUsage, "error", abortSignal.aborted);
    }
  }
}

/** Asks the model for plain text. Used by the Finder bio. */
export async function generatePlainText(input: {
  instructions: string;
  prompt: string;
  temperature?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<string> {
  const timeoutSignal = AbortSignal.timeout(
    input.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  );
  const abortSignal =
    input.signal === undefined
      ? timeoutSignal
      : AbortSignal.any([input.signal, timeoutSignal]);

  stopIfCancelled();
  let sent = false;
  let usage: LanguageModelUsage | undefined;
  let outcome: UsageOutcome = "error";

  try {
    const languageModel = model();
    sent = !abortSignal.aborted;
    const result = await generateText({
      model: languageModel,
      instructions: input.instructions,
      prompt: input.prompt,
      temperature: input.temperature ?? 0.4,
      maxRetries: 0,
      abortSignal,
    });

    usage = result.usage;
    outcome = "ok";
    return result.text;
  } catch (error) {
    usage ??= usageFromError(error);
    throw toAiError(error, timeoutSignal);
  } finally {
    if (sent) {
      const interrupted = outcome === "error" && abortSignal.aborted;
      await recordRequest(usage, outcome, interrupted);
    }
  }
}
