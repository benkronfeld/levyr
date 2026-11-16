"use client";

import { RouteError } from "@/components/common/route-error";

export default function SuppressionError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <RouteError error={error} reset={reset} />;
}
