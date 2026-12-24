"use client";

import { useActionState } from "react";

import { signIn } from "@/lib/auth/actions";
import type { LoginState } from "@/lib/auth/schema";

const INPUT_CLASS =
  "w-full rounded border border-border bg-card px-3 py-2 text-sm text-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-60";

const PRIMARY_BUTTON =
  "inline-flex items-center justify-center rounded bg-brand px-4 py-2 text-sm font-medium text-black transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50";

interface LoginFormProps {
  /** Already validated same-origin path; re-validated again by the action. */
  next: string;
  initialError: string | null;
}

export function LoginForm({ next, initialError }: LoginFormProps) {
  const [state, formAction, pending] = useActionState<LoginState, FormData>(
    signIn,
    { error: initialError },
  );

  return (
    <form action={formAction} className="mt-6 space-y-4">
      <input type="hidden" name="next" value={next} />

      <div>
        <label htmlFor="login-email" className="block text-xs font-medium text-foreground/90">
          Email
        </label>
        <input
          id="login-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          maxLength={320}
          disabled={pending}
          className={`${INPUT_CLASS} mt-1`}
        />
      </div>

      <div>
        <label
          htmlFor="login-password"
          className="block text-xs font-medium text-foreground/90"
        >
          Password
        </label>
        <input
          id="login-password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          maxLength={1024}
          disabled={pending}
          className={`${INPUT_CLASS} mt-1`}
        />
      </div>

      {state.error ? (
        <p role="alert" className="text-sm text-red-300">
          {state.error}
        </p>
      ) : null}

      <button type="submit" disabled={pending} className={`${PRIMARY_BUTTON} w-full`}>
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
