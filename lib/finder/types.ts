/** Finder domain types. Client-safe: the UI imports these shapes. */

export type FinderStatus =
  | "valid"
  | "accept_all"
  | "unknown"
  | "invalid"
  | "webmail"
  | "disposable";

export interface EmailFinderInput {
  /** Null when the caller only has a LinkedIn handle to work from. */
  fullName: string | null;
  domain?: string | null;
  company?: string | null;
  /** The LinkedIn profile slug; the most precise identifier the vendor accepts. */
  linkedinHandle?: string | null;
  /** How long this lookup may take, when the request is short of time. */
  timeoutMs?: number;
}

export interface EmailFinderResult {
  email: string | null;
  status: FinderStatus;
  /** The provider's resolved domain, when it reports one. */
  domain: string | null;
  /** What the provider states about the person, when it does. */
  fullName?: string | null;
  position?: string | null;
  company?: string | null;
  location?: string | null;
  linkedinUrl?: string | null;
}

/** The swap point for the finder vendor (won.dev today). */
export interface EmailFinderProvider {
  readonly name: string;
  find(input: EmailFinderInput): Promise<EmailFinderResult>;
}

/** Only these statuses are shown or used; anything else is hidden. */
export function isDisplayableStatus(
  status: FinderStatus | null | undefined,
): status is "valid" | "accept_all" {
  return status === "valid" || status === "accept_all";
}
