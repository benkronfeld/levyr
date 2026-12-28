import "server-only";

import { formatLinkedInLocation } from "@/lib/import/profile";
import { parseLinkedInUrl } from "@/lib/import/linkedin";
import { ProviderError } from "@/lib/providers/http";

import { linkedinProfileUrl, splitFullName } from "./names";
import type {
  EmailFinderInput,
  EmailFinderProvider,
  EmailFinderResult,
} from "./types";
import { isRecord, wondevRequest } from "./wondev-api";

/*
 * won.dev's person enrichment: one call gives the person's title, employer,
 * location, LinkedIn page and verified work email. An email that is still being
 * searched for comes back as `processing`, and is asked for again; what was
 * already returned is not charged twice.
 */

const PATH = "/enrich/people/find";
const TIMEOUT_MS = 150_000;
/** The least time worth starting another request with. */
const MIN_REQUEST_MS = 10_000;

function text(value: unknown, max = 200): string | null {
  if (typeof value !== "string") return null;
  const clean = value.replace(/\s+/g, " ").trim();
  return clean === "" || clean.length > max ? null : clean;
}

/**
 * Maps a person answer to the provider shape. `risky` is a domain that accepts
 * every address, the same as `accept_all`.
 */
export function parseWondevPerson(body: unknown): EmailFinderResult {
  const data = isRecord(body) && isRecord(body.data) ? body.data : {};
  const person = isRecord(data.person) ? data.person : {};
  const mail = isRecord(data.email) ? data.email : {};

  const email = text(mail.email, 320)?.toLowerCase() ?? null;
  const status =
    email === null
      ? "unknown"
      : mail.status === "verified"
        ? "valid"
        : mail.status === "risky"
          ? "accept_all"
          : "unknown";
  const link = text(person.linkedin_url, 500);
  const page = link === null ? null : parseLinkedInUrl(link, "profile");

  return {
    email,
    status,
    domain: text(person.company_domain, 253)?.toLowerCase() ?? null,
    fullName: text(person.name),
    position: text(person.title),
    company: text(person.company),
    location: formatLinkedInLocation(text(person.location)),
    linkedinUrl: page?.kind === "profile" ? page.url : null,
  };
}

/** Seconds to wait before asking again, or null when this is the answer. */
function retryAfter(body: unknown): number | null {
  if (!isRecord(body) || body.status !== "processing") return null;
  const seconds = body.retry_after_seconds;
  return typeof seconds === "number" && seconds > 0 ? seconds : 30;
}

const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

export const wondevEmailFinder: EmailFinderProvider = {
  name: "wondev",

  async find(input: EmailFinderInput): Promise<EmailFinderResult> {
    const body: Record<string, unknown> = {
      include: ["email"],
      min_email_status: "risky",
    };

    const name = input.fullName ? splitFullName(input.fullName) : null;
    if (name !== null && input.domain) {
      body.first_name = name.first;
      body.last_name = name.last;
      body.domain = input.domain.trim().toLowerCase();
    } else if (input.linkedinHandle != null && input.linkedinHandle !== "") {
      body.linkedin_url = linkedinProfileUrl(input.linkedinHandle);
    } else {
      throw new ProviderError(
        "wondev",
        "invalid_request",
        "A LinkedIn profile, or a full name with a company domain, is required",
      );
    }

    const endsAt = Date.now() + (input.timeoutMs ?? TIMEOUT_MS);
    const ask = () =>
      wondevRequest({
        path: PATH,
        body,
        timeoutMs: endsAt - Date.now(),
        found: (response) => parseWondevPerson(response).email !== null,
      });

    let response = await ask();
    let found = parseWondevPerson(response);
    let pause = retryAfter(response);
    while (
      found.email === null &&
      pause !== null &&
      Date.now() + pause * 1000 + MIN_REQUEST_MS < endsAt
    ) {
      await wait(pause * 1000);
      try {
        response = await ask();
      } catch {
        // The profile already in hand is kept.
        break;
      }
      found = parseWondevPerson(response);
      pause = retryAfter(response);
    }

    return { ...found, domain: found.domain ?? input.domain ?? null };
  },
};
