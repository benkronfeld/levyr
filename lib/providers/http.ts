/**
 * Small JSON-over-HTTP adapter for third-party providers (Generect, Hunter,
 * Tavily).
 *
 * One attempt only: retrying a paid lookup in-request can double-spend credits,
 * so callers decide whether a failed request is worth repeating.
 */

export type ProviderErrorKind =
  | "unavailable"
  | "rate_limited"
  | "auth"
  | "invalid_request"
  | "insufficient_funds"
  | "no_result"
  | "invalid_response";

/** A third-party provider refused or failed the request. Safe to log by kind. */
export class ProviderError extends Error {
  readonly provider: string;
  readonly kind: ProviderErrorKind;
  readonly status: number | null;
  /** A short provider-supplied code (never the request or its secrets). */
  readonly detail: string | null;

  constructor(
    provider: string,
    kind: ProviderErrorKind,
    message?: string,
    options: { status?: number | null; detail?: string | null; cause?: unknown } = {},
  ) {
    super(message ?? `${provider} request failed`, { cause: options.cause });
    this.name = "ProviderError";
    this.provider = provider;
    this.kind = kind;
    this.status = options.status ?? null;
    this.detail = options.detail ?? null;
  }

  get retryable(): boolean {
    return this.kind === "rate_limited" || this.kind === "unavailable";
  }
}

/** Maps an HTTP status to a provider failure kind. */
export function statusToProviderKind(status: number): ProviderErrorKind {
  if (status === 401 || status === 403) return "auth";
  if (status === 402) return "insufficient_funds";
  if (status === 429) return "rate_limited";
  if (status === 400 || status === 422) return "invalid_request";
  if (status === 404) return "no_result";
  if (status >= 500) return "unavailable";
  return "invalid_request";
}

export interface RequestJsonOptions {
  provider: string;
  url: string;
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: unknown;
  timeoutMs?: number;
  signal?: AbortSignal;
  /** Provider-specific status overrides, e.g. Tavily's 432/433/434 limits. */
  classifyStatus?: (
    status: number,
    body: unknown,
  ) => ProviderErrorKind | null;
  /** Reads a short, secret-free provider error code for diagnostics. */
  errorDetail?: (body: unknown, text: string) => string | null;
}

const DEFAULT_TIMEOUT_MS = 15_000;

/** Parses a JSON body without throwing; returns null for empty/non-JSON. */
export function tryParseJson(text: string): unknown {
  if (text.trim() === "") return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function requestJson<T>(
  options: RequestJsonOptions,
): Promise<T> {
  const {
    provider,
    url,
    method = "GET",
    headers = {},
    body,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    signal,
    classifyStatus,
    errorDetail,
  } = options;

  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const combined =
    signal === undefined
      ? timeoutSignal
      : AbortSignal.any([signal, timeoutSignal]);

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers:
        body === undefined
          ? headers
          : { ...headers, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: combined,
      cache: "no-store",
    });
  } catch (error) {
    if (signal?.aborted === true) {
      throw new ProviderError(provider, "unavailable", `${provider} request was cancelled`, {
        cause: error,
      });
    }
    const timedOut = timeoutSignal.aborted;
    throw new ProviderError(
      provider,
      "unavailable",
      timedOut
        ? `${provider} request timed out`
        : `${provider} request failed`,
      { cause: error },
    );
  }

  const text = await response.text();
  const parsed = tryParseJson(text);

  if (!response.ok) {
    const kind =
      classifyStatus?.(response.status, parsed) ??
      statusToProviderKind(response.status);
    throw new ProviderError(
      provider,
      kind,
      `${provider} returned ${response.status}`,
      { status: response.status, detail: errorDetail?.(parsed, text) ?? null },
    );
  }

  if (parsed === null) {
    throw new ProviderError(
      provider,
      "invalid_response",
      `${provider} returned a non-JSON response`,
      { status: response.status },
    );
  }

  return parsed as T;
}
