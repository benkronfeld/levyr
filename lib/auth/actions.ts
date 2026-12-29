"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { isOwnerEmail } from "@/lib/auth/owner";
import { safeNextPath } from "@/lib/auth/redirect";
import { loginSchema, type LoginState } from "@/lib/auth/schema";
import { SPLASH_COOKIE } from "@/lib/auth/splash";
import { env } from "@/lib/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";

// One message for invalid input, bad credentials, and non-owner accounts so
// the form never reveals whether an address exists or is allowed.
const GENERIC_ERROR = "Invalid email or password.";

function configuredOwnerEmail(): string | null {
  try {
    return env.ownerEmail();
  } catch {
    console.error("signIn: OWNER_EMAIL is not configured; denying access.");
    return null;
  }
}

export async function signIn(
  _previousState: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { error: GENERIC_ERROR };
  }

  const nextPath = safeNextPath(formData.get("next"));
  const supabase = await createServerSupabaseClient();

  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error !== null || data.user === null) {
    return { error: GENERIC_ERROR };
  }

  // The proxy is optimistic; re-check the owner here before issuing a session.
  if (!isOwnerEmail(data.user.email, configuredOwnerEmail())) {
    try {
      await supabase.auth.signOut({ scope: "local" });
    } catch {
      // Clearing the cookies is best effort; the redirect still lands on login.
    }
    return { error: GENERIC_ERROR };
  }

  // Read by the app layout, and cleared by the loading screen itself.
  (await cookies()).set(SPLASH_COOKIE, "1", { maxAge: 60, sameSite: "lax" });

  // `redirect` throws, so it must stay outside any try/catch.
  redirect(nextPath);
}

export async function signOut(): Promise<void> {
  const supabase = await createServerSupabaseClient();

  try {
    await supabase.auth.signOut({ scope: "local" });
  } catch {
    // A missing or already-invalid session still needs to reach the login page.
  }

  redirect("/login");
}
