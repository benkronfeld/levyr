"use client";

import { RouteError } from "@/components/common/route-error";

interface FinderErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function FinderError({ error, reset }: FinderErrorProps) {
  return <RouteError error={error} reset={reset} />;
}
