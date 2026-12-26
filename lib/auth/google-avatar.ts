/**
 * The owner's Google profile photo, shown on the Sign out button. The app login
 * is email and password, so the photo is picked up when the owner's own address
 * is connected as a mailbox and kept in the auth user's `user_metadata`.
 */

import { isOwnerEmail } from "@/lib/auth/owner";

const URL_KEY = "google_avatar_url";
const EMAIL_KEY = "google_avatar_email";
const USERINFO_ENDPOINT = "https://www.googleapis.com/oauth2/v3/userinfo";
const REQUEST_TIMEOUT_MS = 5_000;

/** Returns the URL only if it is https on googleusercontent.com. */
export function safeAvatarUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    const host = url.hostname;
    const allowed =
      host === "googleusercontent.com" || host.endsWith(".googleusercontent.com");
    return url.protocol === "https:" && allowed ? url.href : null;
  } catch {
    return null;
  }
}

/** The `user_metadata` patch that stores a photo for the owner. */
export function avatarMetadata(url: string, email: string): Record<string, string> {
  return { [URL_KEY]: url, [EMAIL_KEY]: email };
}

/** The stored photo, only if it was saved for this same email address. */
export function storedAvatarUrl(
  metadata: Record<string, unknown> | undefined,
  email: string,
): string | null {
  const savedFor = metadata?.[EMAIL_KEY];
  if (typeof savedFor !== "string" || !isOwnerEmail(savedFor, email)) return null;
  return safeAvatarUrl(metadata?.[URL_KEY]);
}

/** Null on any failure, including a grant without the profile scope. */
export async function fetchGooglePicture(accessToken: string): Promise<string | null> {
  try {
    const response = await fetch(USERINFO_ENDPOINT, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const body = (await response.json()) as { picture?: unknown } | null;
    return safeAvatarUrl(body?.picture);
  } catch {
    return null;
  }
}
