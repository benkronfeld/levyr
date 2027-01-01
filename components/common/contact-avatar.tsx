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
  /** What a transparent logo sits on; the card colour when not given. */
  imageBackground?: "black" | "white" | null;
  /** Extra classes, e.g. `size-10 text-xs` for a larger detail-card avatar. */
  className?: string;
}

/**
 * A small rounded square shown next to a person or company name, with a
 * person's initials, or a company's logo or initials.
 * Presentational only: the adjacent name is already read by screen readers, so
 * the badge is hidden from the accessibility tree.
 */
export function ContactAvatar({
  name,
  seed,
  kind,
  imageUrl,
  imageBackground,
  className,
}: ContactAvatarProps) {
  const tone = avatarTone(seed);
  const initials =
    kind === "person" ? personInitials(name) : companyInitial(name);

  return (
    <span
      aria-hidden="true"
      data-avatar=""
      className={cn(
        "relative inline-flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-[25%] text-[10px] font-semibold leading-none",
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
          className={cn(
            "absolute inset-0 size-full rounded-[inherit] object-contain",
            imageBackground === "black"
              ? "bg-black"
              : imageBackground === "white"
                ? "bg-white"
                : "bg-card",
          )}
          onError={(event) => {
            // Reveal the initials underneath instead of a broken-image glyph.
            event.currentTarget.hidden = true;
          }}
        />
      ) : null}
    </span>
  );
}
