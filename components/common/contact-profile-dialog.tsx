"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Loader2Icon, SparklesIcon } from "lucide-react";

import { ContactAvatar } from "@/components/common/contact-avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  friendlyApiErrorPayload,
  friendlyApiErrorResponse,
} from "@/lib/api/error-copy";
import { capBio } from "@/lib/bio/text";

export interface ProfileDetail {
  label: string;
  value: ReactNode;
}

interface ContactProfileDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kind: "person" | "company";
  id: string;
  name: string;
  /** The cached three-sentence bio, if one has been generated. */
  bio: string | null;
  /** A company logo URL; people use initials. */
  imageUrl?: string | null;
  details: readonly ProfileDetail[];
  /** Opens the record's edit form; omit to hide the Edit button. */
  onEdit?: () => void;
  /** Called with the generated bio so the parent can keep it across reopens. */
  onBioGenerated?: (bio: string) => void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Why the server produced no bio; a missing reason uses the generic message. */
const BIO_FAILURE_COPY: Record<string, string> = {
  not_configured:
    "Bio generation isn't configured on the server (Tavily and DeepSeek keys, plus DEEPSEEK_MODEL).",
  search_failed: "The web search failed. Try again in a minute.",
  empty_results: "No web results were found for this contact.",
  model_failed:
    "The AI provider rejected the request. Check the DeepSeek key and DEEPSEEK_MODEL (deepseek-flash).",
  ungrounded: "No bio could be grounded in the web results. Try again.",
};

/** The muted dash used when a profile fact is empty. */
export function ProfileEmptyValue() {
  return <span className="text-muted-foreground">—</span>;
}

/**
 * The People/Companies profile card: avatar, name, key facts, and a
 * three-sentence bio. A record with no bio gets a Generate button that runs
 * the same Tavily -> DeepSeek pipeline as the Finder and caches the result.
 */
export function ContactProfileDialog({
  open,
  onOpenChange,
  kind,
  id,
  name,
  bio: initialBio,
  imageUrl,
  details,
  onEdit,
  onBioGenerated,
}: ContactProfileDialogProps) {
  const router = useRouter();
  const [bio, setBio] = useState<string | null>(initialBio);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const endpoint = kind === "person" ? "leads" : "companies";
  // Older cached bios may predate the generation cap; never let one grow the
  // card past the shared limit.
  const shownBio = bio === null ? null : capBio(bio);

  async function generateBio(regenerate = false) {
    setPending(true);
    setError(null);

    try {
      const response = await fetch(`/api/${endpoint}/${id}/bio`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ regenerate }),
      });

      if (!response.ok) {
        setError(await friendlyApiErrorResponse(response));
        return;
      }

      const data: unknown = await response.json();
      const next = isRecord(data) && typeof data.bio === "string" ? data.bio : null;
      if (next === null) {
        const reason =
          isRecord(data) && typeof data.reason === "string"
            ? data.reason
            : null;
        setError(
          (reason !== null ? BIO_FAILURE_COPY[reason] : undefined) ??
            "No bio could be generated.",
        );
        return;
      }

      setBio(next);
      onBioGenerated?.(next);
      router.refresh();
    } catch {
      setError(friendlyApiErrorPayload(null));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        aria-describedby={undefined}
        className="max-h-[90vh] overflow-y-auto sm:max-w-3xl"
      >
        <DialogHeader className="gap-0">
          <div className="flex items-start gap-3 pr-8">
            <ContactAvatar
              name={name}
              seed={id}
              kind={kind}
              imageUrl={imageUrl}
              className="size-11 text-sm"
            />
            <DialogTitle className="mt-0.5 text-xl font-medium tracking-tight break-words text-foreground">
              {name}
            </DialogTitle>
          </div>
        </DialogHeader>

        <div className="grid gap-6 sm:grid-cols-2 sm:gap-0">
          <dl className="space-y-2.5 text-sm sm:pr-8">
            {details.map((detail) => (
              <div
                key={detail.label}
                className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2"
              >
                <dt className="text-muted-foreground">{detail.label}</dt>
                <dd className="min-w-0 break-words text-foreground/90">
                  {detail.value}
                </dd>
              </div>
            ))}
          </dl>

          <div className="min-w-0 sm:border-l sm:border-border sm:pl-8">
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Bio
              </p>
              {shownBio !== null && !pending ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="-my-2 h-7 px-2 text-xs font-normal text-muted-foreground"
                  onClick={() => generateBio(true)}
                >
                  <SparklesIcon aria-hidden="true" className="size-3.5" />
                  Regenerate
                </Button>
              ) : null}
            </div>
            <div className="mt-2">
              {pending ? (
                <span role="status" aria-label="Writing bio">
                  <Loader2Icon
                    aria-hidden="true"
                    className="size-4 animate-spin text-muted-foreground/80"
                  />
                </span>
              ) : shownBio !== null ? (
                <p className="text-sm leading-relaxed break-words text-foreground/90">
                  {shownBio}
                </p>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => generateBio()}
                >
                  <SparklesIcon aria-hidden="true" />
                  Generate bio
                </Button>
              )}
            </div>

            {error !== null ? (
              <p role="alert" className="mt-2 text-sm text-destructive">
                {error}
              </p>
            ) : null}
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={pending}
          >
            Close
          </Button>
          {onEdit !== undefined ? (
            <Button
              type="button"
              variant="brand"
              onClick={onEdit}
              disabled={pending}
            >
              Edit
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
