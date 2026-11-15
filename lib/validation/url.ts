import { z } from "zod";

export const MAX_URL_LENGTH = 500;

const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;

/**
 * Normalizes an optional HTTP(S) URL field.
 *
 * - Trims surrounding whitespace; an empty value means "not provided" (null).
 * - Prepends `https://` when the value has no explicit scheme, so
 *   `example.com/in/ben` becomes `https://example.com/in/ben`.
 * - Accepts only `http:` and `https:`; rejects other schemes, credentials
 *   (`user:pass@host`), malformed hosts, and values over 500 characters.
 *
 * Returns the canonical parsed URL (`new URL(...).toString()`) or null.
 */
export function normalizeOptionalHttpUrl(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed === "" || trimmed.length > MAX_URL_LENGTH) return null;

  const hasScheme = HAS_SCHEME.test(trimmed);
  const candidate = hasScheme ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  if (parsed.username !== "" || parsed.password !== "") return null;
  if (parsed.hostname === "") return null;
  if (parsed.toString().length > MAX_URL_LENGTH) return null;

  return parsed.toString();
}

/**
 * String field that normalizes to a URL or null. Empty strings are allowed and
 * become null; callers add `.nullable().optional()` when the field may be
 * omitted from the payload.
 */
export const optionalHttpUrlSchema = z
  .string()
  .trim()
  .max(MAX_URL_LENGTH, `URL must be ${MAX_URL_LENGTH} characters or fewer.`)
  .refine(
    (value) => value === "" || normalizeOptionalHttpUrl(value) !== null,
    "Enter a valid http(s) URL.",
  )
  .transform((value) => normalizeOptionalHttpUrl(value));
