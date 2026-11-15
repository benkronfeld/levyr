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
}

/**
 * A small circular initials badge shown next to a person or company name.
 * Presentational only: the adjacent name is already read by screen readers,
 * so the badge is hidden from the accessibility tree.
 */
export function ContactAvatar({ name, seed, kind }: ContactAvatarProps) {
  const tone = avatarTone(seed);
  const initials =
    kind === "person" ? personInitials(name) : companyInitial(name);

  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex size-6 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold leading-none",
        tone.bg,
        tone.text,
      )}
    >
      {initials}
    </span>
  );
}
