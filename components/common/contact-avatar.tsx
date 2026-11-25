"use client";

import {
  avatarTone,
  companyInitial,
  personInitials,
} from "@/lib/contacts/avatar";
import { cn } from "@/lib/utils";

export interface ContactAvatarProps {
  /** The person or company name used for the initials. */
  name: string;
  /** The record id, hashed to a stable tone across reloads. */
  seed: string;
  kind: "person" | "company";
  /**
   * A company logo URL. The initials stay underneath, so a slow or broken URL
   * falls back to them instead of a broken image.
   */
  imageUrl?: string | null;
  /** Extra classes, e.g. `size-10 text-xs` for a larger detail-card avatar. */
  className?: string;
}

/**
 * A small circular badge shown next to a person or company name: a company
 * logo when one is known, otherwise initials on a stable pastel tone.
 * Presentational only: the adjacent name is already read by screen readers, so
 * the badge is hidden from the accessibility tree.
 */
export function ContactAvatar({
  name,
  seed,
  kind,
  imageUrl,
  className,
}: ContactAvatarProps) {
  const tone = avatarTone(seed);
  const initials =
    kind === "person" ? personInitials(name) : companyInitial(name);

  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative inline-flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-full text-[10px] font-semibold leading-none",
        tone.bg,
        tone.text,
        className,
      )}
    >
      <span>{initials}</span>
      {imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- a remote company logo is not a bundled asset
        <img
          key={imageUrl}
          src={imageUrl}
          alt=""
          className="absolute inset-0 size-full rounded-full bg-white object-contain"
          onError={(event) => {
            // Reveal the initials underneath instead of a broken-image glyph.
            event.currentTarget.hidden = true;
          }}
        />
      ) : null}
    </span>
  );
}
