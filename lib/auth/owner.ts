/**
 * Pure owner allowlist check. Kept free of `server-only` and Next imports so it
 * can run in the proxy, route handlers, components, and unit tests.
 *
 * Fails closed: a missing session email or a missing/empty OWNER_EMAIL never
 * matches. Addresses are trimmed and compared case-insensitively.
 */
export function isOwnerEmail(
  sessionEmail: string | null | undefined,
  ownerEmail: string | null | undefined,
): boolean {
  if (typeof sessionEmail !== "string" || typeof ownerEmail !== "string") {
    return false;
  }

  const session = sessionEmail.trim().toLowerCase();
  const owner = ownerEmail.trim().toLowerCase();

  if (session === "" || owner === "") return false;

  return session === owner;
}
