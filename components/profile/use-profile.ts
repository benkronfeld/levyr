"use client";

import { useEffect, useState } from "react";

import type { CompanyProfile, PersonProfile } from "@/lib/profile/types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Guards against a 200 that is not a profile (for example the demo build). */
function isProfile(value: unknown, url: string): boolean {
  return (
    isRecord(value) &&
    Array.isArray(value.list_names) &&
    Array.isArray(value.bio_sources) &&
    Array.isArray(
      url.startsWith("/api/companies/") ? value.contacts : value.history,
    )
  );
}

export interface ProfileState<T> {
  /** The last loaded profile; kept while a reload is in flight. */
  data: T | null;
  loading: boolean;
  failed: boolean;
  reload: () => void;
}

/** Loads a profile on mount and again on `reload`; a null url loads nothing. */
export function useProfile<T extends PersonProfile | CompanyProfile>(
  url: string | null,
): ProfileState<T> {
  const [attempt, setAttempt] = useState(0);
  const requestKey = `${url}:${attempt}`;
  const [result, setResult] = useState<{
    key: string | null;
    data: T | null;
    failed: boolean;
  }>({ key: null, data: null, failed: false });

  useEffect(() => {
    if (url === null) return;
    const target = url;
    const controller = new AbortController();

    async function load() {
      try {
        const response = await fetch(target, {
          headers: { Accept: "application/json" },
          cache: "no-store",
          signal: controller.signal,
        });
        const body: unknown = response.ok ? await response.json() : null;
        if (!isRecord(body) || !isProfile(body.profile, target)) {
          throw new Error("No profile");
        }
        setResult({ key: requestKey, data: body.profile as T, failed: false });
      } catch {
        if (controller.signal.aborted) return;
        setResult((current) => ({
          key: requestKey,
          data: current.data,
          failed: true,
        }));
      }
    }

    void load();
    return () => controller.abort();
  }, [url, requestKey]);

  const loading = url !== null && result.key !== requestKey;

  return {
    data: result.data,
    loading,
    failed: !loading && result.failed,
    reload: () => setAttempt((current) => current + 1),
  };
}
