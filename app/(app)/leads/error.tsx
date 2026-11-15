"use client";

import { RouteError } from "@/components/common/route-error";

interface LeadsErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function LeadsError({ error, reset }: LeadsErrorProps) {
  return <RouteError error={error} reset={reset} />;
}
