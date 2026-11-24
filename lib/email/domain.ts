/**
 * The host part of an email address, lowercased; null when the address has no
 * `@` or an empty host. Pure and client-safe, shared by the audience
 * classifier, the opt-out flow, and the bio pipeline.
 */
export function emailDomain(
  email: string | null | undefined,
): string | null {
  if (email === null || email === undefined) return null;

  const trimmed = email.trim();
  const at = trimmed.lastIndexOf("@");
  if (at === -1) return null;

  const domain = trimmed.slice(at + 1).toLowerCase();
  return domain === "" ? null : domain;
}
