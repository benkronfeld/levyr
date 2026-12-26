"use client";

import { LoadingWord } from "@/components/common/loading-word";
import { Loader2Icon } from "lucide-react";

import { Note, Section } from "@/components/profile/shared";
import { Button } from "@/components/ui/button";
import { formatMessageDate } from "@/lib/format/relative-time";
import type { ConversationEntry } from "@/lib/profile/types";
import { cn } from "@/lib/utils";

/** The emails exchanged with a person, oldest first. */
export function ConversationHistory({
  history,
  partial,
  loading,
  failed,
  onRetry,
  timeZone,
}: {
  /** Null until the profile has loaded. */
  history: readonly ConversationEntry[] | null;
  /** Some replies could not be read from the mailbox. */
  partial: boolean;
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
  timeZone: string;
}) {
  return (
    <Section title="Conversation history">
      {loading ? (
        <p
          role="status"
          className="flex items-center gap-2 text-sm text-muted-foreground"
        >
          <Loader2Icon aria-hidden="true" className="size-4 animate-spin" />
          <LoadingWord />
        </p>
      ) : failed ? (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm text-destructive">
            Could not load email history.
          </p>
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>
            Retry
          </Button>
        </div>
      ) : null}

      {history !== null ? (
        <>
          {partial ? <Note>Some replies could not be loaded.</Note> : null}
          {history.length === 0 ? (
            <Note>No emails yet.</Note>
          ) : (
            <ol>
              {history.map((entry) => (
                <Entry key={entry.id} entry={entry} timeZone={timeZone} />
              ))}
            </ol>
          )}
        </>
      ) : null}
    </Section>
  );
}

/** One point on the timeline: date and sender, then a one-line summary. */
function Entry({
  entry,
  timeZone,
}: {
  entry: ConversationEntry;
  timeZone: string;
}) {
  const inbound = entry.direction === "inbound";
  return (
    <li className="group relative pb-3 pl-5 text-sm last:pb-0">
      {/* The line to the next point, then this point: filled for a reply. */}
      <span
        aria-hidden="true"
        className="absolute top-3 -bottom-1 left-[4px] w-px bg-border group-last:hidden"
      />
      <span
        aria-hidden="true"
        className={cn(
          "absolute top-1 left-0 size-[9px] rounded-full border border-foreground",
          inbound ? "bg-foreground" : "bg-card",
        )}
      />
      <p className="flex items-baseline justify-between gap-3 text-xs text-muted-foreground">
        <span className="truncate">{inbound ? entry.contact_name : "You"}</span>
        <time dateTime={entry.at} className="shrink-0">
          {formatMessageDate(entry.at, timeZone)}
        </time>
      </p>
      <p className="break-words text-foreground">{entry.summary}</p>
    </li>
  );
}
