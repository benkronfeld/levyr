"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Loader2Icon } from "lucide-react";
import type { ZodError } from "zod";

import { AddToListDialog } from "@/components/finder/add-to-list-dialog";
import { FinderResult } from "@/components/finder/finder-result";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  friendlyApiErrorPayload,
  friendlyApiErrorResponse,
} from "@/lib/api/error-copy";
import { finderSearchSchema } from "@/lib/finder/schema";
import type { FinderLookup } from "@/lib/finder/types";
import { listGroups } from "@/lib/lists/tree";
import type { ListTree } from "@/lib/lists/types";

interface FinderWorkspaceProps {
  tree: ListTree;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isFinderLookup(value: unknown): value is FinderLookup {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    typeof value.full_name === "string" &&
    typeof value.domain === "string" &&
    (value.email === null || typeof value.email === "string") &&
    typeof value.hidden === "boolean" &&
    typeof value.persisted === "boolean"
  );
}

function toFieldErrors(error: ZodError): Record<string, string> {
  const flattened = error.flatten();
  const result: Record<string, string> = {};

  for (const [key, messages] of Object.entries(flattened.fieldErrors)) {
    if (Array.isArray(messages) && messages.length > 0) {
      result[key] = messages[0];
    }
  }

  return result;
}

/** The Finder page: search by name and domain, then bio and add to a list. */
export function FinderWorkspace({ tree }: FinderWorkspaceProps) {
  const nameId = useId();
  const domainId = useId();
  const nameErrorId = useId();
  const domainErrorId = useId();

  const [fullName, setFullName] = useState("");
  const [domain, setDomain] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [lookup, setLookup] = useState<FinderLookup | null>(null);
  const [generatedBio, setGeneratedBio] = useState<string | null>(null);
  const [bioPending, setBioPending] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [addedListNames, setAddedListNames] = useState<string[] | null>(null);

  const searchAbort = useRef<AbortController | null>(null);
  const bioAbort = useRef<AbortController | null>(null);
  // The last lookup id a bio was requested for. A new search clears it, so an
  // aborted or failed request can be retried; a cached bio is never re-bought.
  const bioRequested = useRef<string | null>(null);

  const hasLists = listGroups(tree).length > 0;

  useEffect(() => {
    return () => {
      searchAbort.current?.abort();
      bioAbort.current?.abort();
    };
  }, []);

  function requestBio(nextLookup: FinderLookup) {
    if (!nextLookup.persisted || nextLookup.hidden || nextLookup.email === null) {
      return;
    }
    if (nextLookup.bio !== null && nextLookup.bio.trim() !== "") return;
    if (bioRequested.current === nextLookup.id) return;

    bioRequested.current = nextLookup.id;
    bioAbort.current?.abort();
    const controller = new AbortController();
    bioAbort.current = controller;
    setBioPending(true);

    void (async () => {
      try {
        const response = await fetch(`/api/finder/${nextLookup.id}/bio`, {
          method: "POST",
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });
        if (!response.ok) return;

        const data: unknown = await response.json();
        if (controller.signal.aborted || bioAbort.current !== controller) return;

        if (isRecord(data)) {
          const bio = data.bio;
          if (typeof bio === "string" && bio.trim() !== "") {
            setGeneratedBio(bio);
          }
        }
      } catch {
        // The bio is optional; every failure leaves the result without one.
      } finally {
        if (bioAbort.current === controller) setBioPending(false);
      }
    })();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const parsed = finderSearchSchema.safeParse({
      full_name: fullName,
      domain,
    });
    if (!parsed.success) {
      setFieldErrors(toFieldErrors(parsed.error));
      return;
    }

    setFieldErrors({});
    setSearchError(null);
    setLookup(null);
    setGeneratedBio(null);
    setBioPending(false);
    setAddedListNames(null);
    setAddOpen(false);

    searchAbort.current?.abort();
    bioAbort.current?.abort();
    bioAbort.current = null;
    bioRequested.current = null;
    const controller = new AbortController();
    searchAbort.current = controller;
    setSearching(true);

    try {
      const response = await fetch("/api/finder/search", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(parsed.data),
        signal: controller.signal,
      });

      if (searchAbort.current !== controller) return;

      if (!response.ok) {
        setSearchError(await friendlyApiErrorResponse(response));
        return;
      }

      const data: unknown = await response.json();
      if (searchAbort.current !== controller) return;

      const nextLookup =
        isRecord(data) && isFinderLookup(data.lookup) ? data.lookup : null;
      if (nextLookup === null) {
        setSearchError(friendlyApiErrorPayload(null));
        return;
      }

      setLookup(nextLookup);
      requestBio(nextLookup);
    } catch {
      if (!controller.signal.aborted) {
        setSearchError(friendlyApiErrorPayload(null));
      }
    } finally {
      if (searchAbort.current === controller) setSearching(false);
    }
  }

  const bio =
    lookup !== null &&
    lookup.bio !== null &&
    lookup.bio.trim() !== ""
      ? lookup.bio
      : generatedBio;

  return (
    <div className="flex flex-col gap-5">
      <div className="rounded-lg border border-gray-200 bg-white p-6">
        <form
          onSubmit={handleSubmit}
          className="flex flex-col gap-4"
          noValidate
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={nameId}>Full name</Label>
              <Input
                id={nameId}
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                autoComplete="off"
                aria-invalid={fieldErrors.full_name ? true : undefined}
                aria-describedby={
                  fieldErrors.full_name ? nameErrorId : undefined
                }
              />
              {fieldErrors.full_name ? (
                <p id={nameErrorId} className="text-xs text-destructive">
                  {fieldErrors.full_name}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={domainId}>Company domain</Label>
              <Input
                id={domainId}
                value={domain}
                onChange={(event) => setDomain(event.target.value)}
                autoComplete="off"
                inputMode="url"
                spellCheck={false}
                placeholder="acme.com"
                aria-invalid={fieldErrors.domain ? true : undefined}
                aria-describedby={
                  fieldErrors.domain ? domainErrorId : undefined
                }
              />
              {fieldErrors.domain ? (
                <p
                  id={domainErrorId}
                  className="text-xs text-destructive"
                >
                  {fieldErrors.domain}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              type="submit"
              variant="brand"
              disabled={searching}
              className="w-full sm:w-auto"
            >
              {searching ? (
                <Loader2Icon aria-hidden="true" className="animate-spin" />
              ) : null}
              Search
            </Button>
          </div>
        </form>

        {searchError !== null ? (
          <p role="alert" className="mt-4 text-sm text-destructive">
            {searchError}
          </p>
        ) : null}
      </div>

      {lookup !== null ? (
        <FinderResult
          lookup={lookup}
          bio={bio}
          bioPending={bioPending}
          hasLists={hasLists}
          addedListNames={addedListNames}
          onAddToList={() => setAddOpen(true)}
        />
      ) : null}

      {lookup !== null &&
      lookup.persisted &&
      !lookup.hidden &&
      lookup.email !== null ? (
        <AddToListDialog
          open={addOpen}
          onOpenChange={setAddOpen}
          lookupId={lookup.id}
          tree={tree}
          onAdded={(lists) => setAddedListNames(lists.map((list) => list.name))}
        />
      ) : null}
    </div>
  );
}
