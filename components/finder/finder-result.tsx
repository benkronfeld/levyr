"use client";

import { Loader2Icon } from "lucide-react";

import { ContactAvatar } from "@/components/common/contact-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { capBio } from "@/lib/bio/text";
import type { FinderLookup } from "@/lib/finder/types";

interface FinderResultProps {
  lookup: FinderLookup;
  /** A generated bio, used when the lookup was returned without one. */
  bio: string | null;
  bioPending: boolean;
  hasLists: boolean;
  addedListNames: string[] | null;
  onAddToList: () => void;
}

/** One Finder answer: a visible email (with bio) or a hidden-result line. */
export function FinderResult({
  lookup,
  bio,
  bioPending,
  hasLists,
  addedListNames,
  onAddToList,
}: FinderResultProps) {
  if (lookup.hidden || lookup.email === null) {
    return (
      <div className="rounded-lg border border-gray-200 bg-white p-6">
        <p className="text-sm text-gray-700">
          No verified email found for this name and domain.
        </p>
      </div>
    );
  }

  const statusLabel = lookup.status === "accept_all" ? "Accept-all" : "Valid";
  const shownBio = bio === null ? null : capBio(bio);

  return (
    <section
      aria-label="Finder result"
      className="rounded-lg border border-gray-200 bg-white p-6"
    >
      <div className="grid gap-5 sm:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] sm:gap-8">
        <div className="flex min-w-0 flex-col">
          <div className="flex items-start gap-3">
            <ContactAvatar
              name={lookup.full_name}
              seed={lookup.id}
              kind="person"
              className="size-10 text-xs"
            />
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-medium text-black">
                  {lookup.full_name}
                </h2>
                <Badge
                  variant="outline"
                  className="bg-gray-200 text-black"
                >
                  {statusLabel}
                </Badge>
              </div>
              <p className="text-lg font-medium tracking-tight break-all text-black">
                {lookup.email}
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            {!lookup.persisted ? (
              <p className="text-sm text-gray-600">
                Not saved — search again to retry.
              </p>
            ) : addedListNames !== null ? (
              <p className="text-sm text-gray-600">
                {addedListNames.length === 1
                  ? `Added to ${addedListNames[0]}.`
                  : `Added to ${addedListNames.length} lists.`}
              </p>
            ) : (
              <>
                <Button
                  type="button"
                  variant="outline"
                  onClick={onAddToList}
                  disabled={!hasLists}
                >
                  Add to lists
                </Button>
                {!hasLists ? (
                  <p className="text-sm text-gray-600">Create a list first.</p>
                ) : null}
              </>
            )}
          </div>
        </div>

        <div className="min-w-0 sm:border-l sm:border-gray-100 sm:pl-8">
          {bioPending ? (
            <span role="status" aria-label="Writing bio">
              <Loader2Icon
                aria-hidden="true"
                className="size-4 animate-spin text-gray-400"
              />
            </span>
          ) : shownBio !== null ? (
            <p className="text-sm leading-relaxed break-words text-gray-700">
              {shownBio}
            </p>
          ) : (
            <p className="text-sm text-gray-400">No bio available.</p>
          )}
        </div>
      </div>
    </section>
  );
}
