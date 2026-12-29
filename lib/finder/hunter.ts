import "server-only";

import { stopIfCancelled } from "@/lib/progress/limit";
import { env } from "@/lib/env";
import { ProviderError, requestJson } from "@/lib/providers/http";
import { recordUsage } from "@/lib/usage/record";
import type { UsageOutcome } from "@/lib/usage/types";

import type {
  EmailFinderInput,
  EmailFinderProvider,
  EmailFinderResult,
  FinderStatus,
} from "./types";

const HUNTER_FINDER_URL = "https://api.hunter.io/v2/email-finder";
const HUNTER_TIMEOUT_MS = 15_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function asStatus(raw: string | null, acceptAll: boolean): FinderStatus {
  switch (raw) {
    case "valid":
    case "accept_all":
    case "unknown":
    case "invalid":
    case "webmail":
    case "disposable":
      return raw;
    default:
      return acceptAll ? "accept_all" : "unknown";
  }
}

function readDomain(data: Record<string, unknown>): string | null {
  return typeof data.domain === "string" && data.domain.trim() !== ""
    ? data.domain.trim().toLowerCase()
    : null;
}

function readText(data: Record<string, unknown>, key: string): string | null {
  const value = data[key];
  return typeof value === "string" && value.trim() !== ""
    ? value.trim().slice(0, 200)
    : null;
}

/**
 * Maps Hunter's Email Finder response to the provider shape. A missing email
 * is stored as `unknown` so the lookup is never purchased twice.
 */
export function parseHunterFinderResponse(body: unknown): EmailFinderResult {
  if (!isRecord(body) || !isRecord(body.data)) {
    return {
      email: null,
      status: "unknown",
      domain: null,
      position: null,
      company: null,
    };
  }

  const data = body.data;
  const email =
    typeof data.email === "string" && data.email.trim() !== ""
      ? data.email.trim().toLowerCase()
      : null;
  const domain = readDomain(data);
  const position = readText(data, "position");
  const company = readText(data, "company");

  if (email === null) {
    return { email: null, status: "unknown", domain, position, company };
  }

  const verification = isRecord(data.verification) ? data.verification : null;
  const rawStatus =
    verification !== null && typeof verification.status === "string"
      ? verification.status.toLowerCase()
      : null;

  return {
    email,
    status: asStatus(rawStatus, data.accept_all === true),
    domain,
    position,
    company,
  };
}

/** Reads Hunter's short error id (`invalid_domain`, `claimed_email`, …). */
export function hunterErrorId(body: unknown): string | null {
  if (!isRecord(body) || !Array.isArray(body.errors)) return null;
  const first = body.errors[0];
  if (!isRecord(first) || typeof first.id !== "string") return null;
  return first.id.slice(0, 100);
}

function hunterKey(): string {
  try {
    return env.hunterApiKey();
  } catch {
    throw new ProviderError("hunter", "auth", "Hunter is not configured");
  }
}

/** Hunter Email Finder behind the `EmailFinderProvider` interface. */
export const hunterEmailFinder: EmailFinderProvider = {
  name: "hunter",

  async find(input: EmailFinderInput): Promise<EmailFinderResult> {
    const params = new URLSearchParams();
    if (input.linkedinHandle != null && input.linkedinHandle !== "") {
      params.set("linkedin_handle", input.linkedinHandle);
    }
    if (input.fullName != null && input.fullName !== "") {
      params.set("full_name", input.fullName);
    }
    if (input.domain != null) params.set("domain", input.domain);
    if (input.company != null) params.set("company", input.company);

    if ([...params.keys()].length === 0) {
      throw new ProviderError(
        "hunter",
        "invalid_request",
        "A name, LinkedIn handle, or company is required",
      );
    }
    stopIfCancelled();
    // Read before the request: a missing key sends nothing and records nothing.
    const key = hunterKey();
    let outcome: UsageOutcome = "error";

    try {
      const body = await requestJson<unknown>({
        provider: "hunter",
        url: `${HUNTER_FINDER_URL}?${params.toString()}`,
        headers: { "x-api-key": key },
        timeoutMs: HUNTER_TIMEOUT_MS,
        classifyStatus: (status, parsed) => {
          if (status === 451) return "invalid_request";
          if (status === 400 && hunterErrorId(parsed) === "invalid_domain") {
            return "invalid_request";
          }
          return null;
        },
        errorDetail: (parsed) => hunterErrorId(parsed),
      });

      const found = parseHunterFinderResponse(body);
      outcome = found.email === null ? "not_found" : "ok";
      return found;
    } catch (error) {
      if (error instanceof ProviderError && error.kind === "no_result") {
        outcome = "not_found";
      }
      throw error;
    } finally {
      await recordUsage({ provider: "hunter", outcome });
    }
  },
};
