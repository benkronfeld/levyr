import "server-only";

import { redirect, unstable_rethrow } from "next/navigation";
import { cache } from "react";

import { storedAvatarUrl } from "@/lib/auth/google-avatar";
import { isOwnerEmail } from "@/lib/auth/owner";
import { isSessionExpired } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";

/** The only user shape exposed to application code. */
export interface OwnerUser {
  id: string;
  email: string;
  /** The owner's Google photo, once their address has been connected. */
  avatarUrl?: string | null;
}

function configuredOwnerEmail(): string | null {
  try {
    return env.ownerEmail();
  } catch {
    console.error("getOwner: OWNER_EMAIL is not configured; denying access.");
    return null;
  }
}

/**
 * Authoritative owner check for Server Components and Server Actions.
 *
 * Uses `auth.getUser()` (validated against the Auth server) rather than
 * `getSession()`, which trusts the cookie contents. The proxy is optimistic
 * only; every protected layout and mutating action must call this (directly or
 * through `requireOwner`) before trusting or writing data.
 *
 * Also rejects a session signed in more than 12 hours ago.
 *
 * Cached per request by React so a layout and a page do not repeat the call.
 */
export const getOwner = cache(async (): Promise<OwnerUser | null> => {
  try {
    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase.auth.getUser();

    if (error !== null || data.user === null) return null;

    const email = data.user.email;
    if (typeof email !== "string") return null;
    if (!isOwnerEmail(email, configuredOwnerEmail())) return null;

    // Read only the access token; `getUser()` above already validated it.
    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token;
    if (isSessionExpired(accessToken, Date.now())) return null;

    const avatarUrl = storedAvatarUrl(data.user.user_metadata, email);
    return { id: data.user.id, email, avatarUrl };
  } catch (error) {
    // Never swallow Next's dynamic-rendering bailout (or redirect/notFound):
    // doing so would let a cookie-reading page be generated statically.
    unstable_rethrow(error);
    return null;
  }
});

/** Returns the owner or redirects to the login screen. */
export async function requireOwner(): Promise<OwnerUser> {
  const owner = await getOwner();
  if (owner === null) redirect("/login");
  return owner;
}
