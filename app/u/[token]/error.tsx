"use client";

import { RouteError } from "@/components/common/route-error";

interface OptOutErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function OptOutError({ error, reset }: OptOutErrorProps) {
  return (
    <main className="flex min-h-svh items-center justify-center bg-background px-4 py-12">
      <RouteError error={error} reset={reset} />
    </main>
  );
}
