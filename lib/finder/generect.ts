import "server-only";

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

const GENERECT_FIND_URL = "https://api.generect.com/api/v1/email/find/";
const GENERECT_TIMEOUT_MS = 150_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/**
 * Maps Generect's `result` and `catch_all` to the provider shape. A catch-all
 * domain is the equivalent of Hunter's `accept_all`.
 */
function asStatus(raw: string | null, catchAll: boolean): FinderStatus {
  switch (raw) {
    case "valid":
      return catchAll ? "accept_all" : "valid";
    case "invalid":
      return "invalid";
    default:
      return "unknown";
  }
}

/**
 * Maps Generect's Find email response to the provider shape. A missing email
 * (a free, not-found answer) is stored as `unknown` so the lookup is never
 * purchased twice.
 */
export function parseGenerectFinderResponse(body: unknown): EmailFinderResult {
  if (!isRecord(body) || !isRecord(body.data)) {
    return { email: null, status: "unknown", domain: null };
  }

  const data = body.data;
  const email =
    typeof data.valid_email === "string" && data.valid_email.trim() !== ""
      ? data.valid_email.trim().toLowerCase()
      : null;
  const rawResult =
    typeof data.result === "string" ? data.result.trim().toLowerCase() : null;
  // The live API sends the flag as a string.
  const catchAll = data.catch_all === true || data.catch_all === "true";

  if (email === null) {
    return {
      email: null,
      status: rawResult === "invalid" ? "invalid" : "unknown",
      domain: null,
    };
  }

  return { email, status: asStatus(rawResult, catchAll), domain: null };
}

/** Reads Generect's error detail (a short string, or a field-error map's keys). */
export function generectErrorDetail(body: unknown): string | null {
  if (!isRecord(body)) return null;
  if (typeof body.detail === "string" && body.detail.trim() !== "") {
    return body.detail.trim().slice(0, 100);
  }
  return null;
}

/** A 200 body that carries `meta.status: "error"` is still a failed lookup. */
export function generectMetaError(body: unknown): string | null {
  if (!isRecord(body) || !isRecord(body.meta)) return null;
  if (body.meta.status !== "error") return null;
  return typeof body.meta.error === "string" && body.meta.error.trim() !== ""
    ? body.meta.error.trim().slice(0, 100)
    : "generect_error";
}

/** The finder refuses accented names: "Lütke" is sent as "Lutke". */
function plainLetters(value: string): string {
  return value.normalize("NFKD").replace(/\p{M}/gu, "");
}

const HONORIFICS = new Set(["dr", "mr", "mrs", "ms", "mx", "prof"]);
const SUFFIXES = new Set(
  "jr sr ii iii iv phd md mba cfa cpa pe pmp esq jd dds rn".split(" "),
);
/** Words that belong to the surname after them: "van der Berg". */
const PARTICLES = new Set(
  "al bin da de del della den der di dos du el la le st ten ter van von".split(
    " ",
  ),
);

const bare = (word: string) => word.toLowerCase().replace(/\./g, "");

/**
 * Splits a full name into the parts Generect takes, without the titles,
 * nicknames and credentials that would spoil the address. A name with one
 * token cannot be looked up by name, so it returns null.
 */
export function splitFullName(
  fullName: string,
): { first: string; middle?: string; last: string } | null {
  const stated = plainLetters(fullName).replace(/\([^)]*\)|"[^"]*"|“[^”]*”/g, " ");
  const [head = "", tail = ""] = stated.split(",").map((part) => part.trim());
  // "Doe, Jane" is surname first; anything else after a comma is a credential.
  const surnameFirst =
    !/\s/.test(head) && tail !== "" && !SUFFIXES.has(bare(tail));
  const parts = (surnameFirst ? `${tail} ${head}` : head)
    .split(/\s+/)
    .filter(Boolean);
  while (parts.length > 2 && HONORIFICS.has(bare(parts[0]))) parts.shift();
  while (parts.length > 2 && SUFFIXES.has(bare(parts.at(-1)!))) parts.pop();
  if (parts.length < 2) return null;

  let start = parts.length - 1;
  while (start > 1 && PARTICLES.has(bare(parts[start - 1]))) start -= 1;
  const middle = parts.slice(1, start).join(" ").replace(/\./g, "");
  return {
    first: parts[0],
    ...(middle === "" ? {} : { middle }),
    last: parts.slice(start).join(" "),
  };
}

/** Generect takes a profile URL, not the bare LinkedIn slug. */
export function linkedinProfileUrl(handle: string): string {
  const trimmed = handle.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://www.linkedin.com/in/${trimmed.replace(/^\/+|\/+$/g, "")}`;
}

function generectKey(): string {
  try {
    return env.generectApiKey();
  } catch {
    throw new ProviderError("generect", "auth", "Generect is not configured");
  }
}

/** Generect Find email behind the `EmailFinderProvider` interface. */
export const generectEmailFinder: EmailFinderProvider = {
  name: "generect",

  async find(input: EmailFinderInput): Promise<EmailFinderResult> {
    const body: Record<string, string> = {};

    // Name and domain go first: a plan without people data refuses a profile
    // URL outright.
    const name = input.fullName ? splitFullName(input.fullName) : null;
    if (name !== null && input.domain) {
      body.first_name = name.first;
      if (name.middle !== undefined) body.middle_name = name.middle;
      body.last_name = name.last;
      body.domain = input.domain.trim().toLowerCase();
    } else if (input.linkedinHandle != null && input.linkedinHandle !== "") {
      body.linkedin_url = linkedinProfileUrl(input.linkedinHandle);
    } else {
      throw new ProviderError(
        "generect",
        "invalid_request",
        "A first and last name with a company domain is required",
      );
    }

    // Read before the request: a missing key sends nothing and records nothing.
    const key = generectKey();
    let outcome: UsageOutcome = "error";

    try {
      const response = await requestJson<unknown>({
        provider: "generect",
        url: GENERECT_FIND_URL,
        method: "POST",
        headers: { authorization: `Token ${key}` },
        body,
        timeoutMs: input.timeoutMs ?? GENERECT_TIMEOUT_MS,
        classifyStatus: (status) =>
          status === 402 ? "insufficient_funds" : null,
        errorDetail: (parsed) => generectErrorDetail(parsed),
      });

      const metaError = generectMetaError(response);
      if (metaError !== null) {
        throw new ProviderError(
          "generect",
          "unavailable",
          "Generect returned an error result",
          { detail: metaError },
        );
      }

      const found = parseGenerectFinderResponse(response);
      outcome = found.email === null ? "not_found" : "ok";
      return { ...found, domain: input.domain ?? null };
    } catch (error) {
      if (error instanceof ProviderError && error.kind === "no_result") {
        outcome = "not_found";
      }
      throw error;
    } finally {
      await recordUsage({ provider: "generect", outcome });
    }
  },
};
