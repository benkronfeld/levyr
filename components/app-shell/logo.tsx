"use client";

import Image from "next/image";

/**
 * The supplied logo is a 2172x724 PNG (3:1) lockup: the caveman mark followed by
 * the "Gatherer" wordmark. The image always renders at 32px high (h-8), which
 * makes the full lockup 96px wide, so the mark never changes size.
 *
 * The lockup is drawn as two slices of the same image so the wordmark can sit a
 * couple of pixels farther from the mark than the artwork does. The mark slice
 * shows the first 24px; the wordmark slice (`-left-6` puts the shared image back
 * at its origin) is clipped to the remaining 72px and separated by a 2px gap.
 *
 * The mark artwork is not optically centered in that first 24px: its pixels run
 * from 122 to 513 of the 2172 (about 5.4px to 22.7px at this height), so its
 * visible center sits ~2px right of the slice center. The whole mark slice is
 * therefore pulled 2px left (`-left-0.5`), which starts the visible window 2px
 * into the artwork and centers the mark on the nav icons; the wrapper clips the
 * overhang, and because the slice ends before the wordmark's first pixel, no
 * letter edge can peek out while the rail is collapsed. The expanded header
 * adds the same 2px to its left padding.
 *
 * The wrapper clips everything to the caveman mark (24px) when the rail is
 * collapsed and animates its width open to 98px when the rail expands, sliding
 * the wordmark into view.
 */
const LOGO_SRC = "/Gatherer%20Caveman%20Logo%20(1).png";

interface LogoProps {
  expanded?: boolean;
  priority?: boolean;
  className?: string;
}

export function Logo({ expanded = false, priority = false, className = "" }: LogoProps) {
  return (
    <span
      className={`inline-flex h-8 shrink-0 overflow-hidden transition-[width] duration-300 ease-in-out ${
        expanded ? "w-[98px]" : "w-6"
      } ${className}`}
    >
      <span className="relative -left-0.5 h-8 w-6 shrink-0 overflow-hidden">
        <Image
          src={LOGO_SRC}
          alt=""
          width={2172}
          height={724}
          priority={priority}
          className="absolute left-0 top-0 h-8 w-auto max-w-none"
        />
      </span>
      <span className="relative ml-0.5 h-8 w-[72px] shrink-0 overflow-hidden">
        <Image
          src={LOGO_SRC}
          alt=""
          width={2172}
          height={724}
          className="absolute -left-6 top-0 h-8 w-auto max-w-none"
        />
      </span>
    </span>
  );
}
