import "server-only";

import { createDeepSeek } from "@ai-sdk/deepseek";
import {
  APICallError,
  JSONParseError,
  NoOutputGeneratedError,
  Output,
  TypeValidationError,
  generateText,
} from "ai";
import type { z } from "zod";

import { env, optionalEnv } from "@/lib/env";

export type AiErrorKind =
  | "unavailable"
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

  return new AiProviderError("unavailable", "DeepSeek request failed", {
    cause: error,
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

  try {
    const result = await generateText({
      model: model(),
      instructions: input.instructions,
      prompt: input.prompt,
      output: Output.object({ schema: input.schema }),
      temperature: input.temperature ?? 0,
      maxRetries: 0,
      abortSignal,
    });

    return input.schema.parse(result.output);
  } catch (error) {
    throw toAiError(error, timeoutSignal);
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

  try {
    const result = await generateText({
      model: model(),
      instructions: input.instructions,
      prompt: input.prompt,
      temperature: input.temperature ?? 0.4,
      maxRetries: 0,
      abortSignal,
    });

    return result.text;
  } catch (error) {
    throw toAiError(error, timeoutSignal);
  }
}
