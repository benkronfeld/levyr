import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";

import { getOwner } from "@/lib/auth/current-user";
import { safeNextPath } from "@/lib/auth/redirect";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Log in" };

type LoginPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function firstParam(value: string | string[] | undefined): string | undefined {
  const first = Array.isArray(value) ? value[0] : value;
  const trimmed = first?.trim();
  return trimmed ? trimmed : undefined;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const owner = await getOwner();
  if (owner !== null) redirect("/leads");

  const params = await searchParams;
  const nextPath = safeNextPath(firstParam(params.next));

  // The login form reports its own errors. A `?error=` value only signals that
  // an earlier attempt failed, so never echo the raw parameter back.
  const initialError = firstParam(params.error)
    ? "Sign in failed. Try again."
    : null;

  return (
    <div className="rounded-lg border border-border bg-card p-6 sm:p-8">
      <Image
        src="/levyr-logo-vector.png"
        alt="Levyr"
        width={4910}
        height={1516}
        priority
        className="h-10 w-auto"
      />

      <h1 className="mt-6 text-xl font-medium tracking-tight">Sign in</h1>
      <p className="mt-1 text-sm text-muted-foreground">Private access to Levyr.</p>

      <LoginForm next={nextPath} initialError={initialError} />
    </div>
  );
}
