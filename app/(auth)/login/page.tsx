import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";

import { getOwner } from "@/lib/auth/current-user";
import { DEFAULT_NEXT_PATH, safeNextPath } from "@/lib/auth/redirect";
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
  if (owner !== null) redirect(DEFAULT_NEXT_PATH);

  const params = await searchParams;
  const nextPath = safeNextPath(firstParam(params.next));

  // The login form reports its own errors. A `?error=` value only signals that
  // an earlier attempt failed, so never echo the raw parameter back.
  const initialError = firstParam(params.error)
    ? "Sign in failed. Try again."
    : null;

  return (
    <div className="flex flex-col items-center gap-10">
      <h1 className="sr-only">Sign in</h1>
      <Link href="/" aria-label="Levyr home" className="rounded-sm">
        <Image
          src="/levyr-logo-vector.png"
          alt="Levyr"
          width={4910}
          height={1516}
          priority
          className="h-10 w-auto"
        />
      </Link>
      <LoginForm next={nextPath} initialError={initialError} />
    </div>
  );
}
