"use client";

import { useEffect } from "react";

import { Button } from "@/components/ui/button";

interface RouteErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export function RouteError({ error, reset }: RouteErrorProps) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div
      role="alert"
      className="mx-auto w-full max-w-lg rounded-lg border border-gray-200 bg-white p-6"
    >
      <h2 className="text-base font-medium text-black">Something went wrong</h2>
      <p className="mt-1 text-sm text-gray-600">
        {error.message || "An unexpected error occurred."}
      </p>
      {error.digest ? (
        <p className="mt-2 text-xs text-gray-500">Reference: {error.digest}</p>
      ) : null}
      <Button type="button" className="mt-4" onClick={reset}>
        Try again
      </Button>
    </div>
  );
}
