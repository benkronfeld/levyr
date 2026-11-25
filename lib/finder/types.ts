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
}

export interface EmailFinderResult {
  email: string | null;
  status: FinderStatus;
  /** The provider's resolved domain, when it reports one. */
  domain: string | null;
  /** The provider's position and employer, when it reports them. */
  position?: string | null;
  company?: string | null;
}

/** The swap point for the finder vendor (Generect today). */
export interface EmailFinderProvider {
  readonly name: string;
  find(input: EmailFinderInput): Promise<EmailFinderResult>;
}

/** The shape returned to the Finder page. Hidden lookups null out the email. */
export interface FinderLookup {
  id: string;
  full_name: string;
  domain: string;
  email: string | null;
  status: "valid" | "accept_all" | null;
  bio: string | null;
  bio_sources: string[];
  hidden: boolean;
  looked_up_at: string;
  /**
   * False when the provider answered but the cache row could not be written;
   * the email is shown, but Add to lists and the bio need a saved lookup.
   */
  persisted: boolean;
}

/** Only these statuses are shown to Ben; anything else is stored but hidden. */
export function isDisplayableStatus(
  status: FinderStatus | null | undefined,
): status is "valid" | "accept_all" {
  return status === "valid" || status === "accept_all";
}

export function toDisplayStatus(
  status: FinderStatus | null | undefined,
): "valid" | "accept_all" | null {
  return isDisplayableStatus(status) ? status : null;
}
