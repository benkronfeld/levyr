"use client";

import { RouteError } from "@/components/common/route-error";

export default function NewSequenceError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <RouteError error={error} reset={reset} />;
}
