"use client";

import Image from "next/image";

/**
 * White and purple Levyr artwork on transparency, tight-cropped for the dark theme:
 * - `/levyr-mark.png` (437x544) is the lever mark, shown when only the icon is
 *   wanted (`expanded={false}`).
 * - `/levyr-wordmark.png` (1104x397) is the mark plus the "Levyr" wordmark, shown
 *   in the mobile header (the side navs use the icon mark only).
 *
 * `size` sets the rendered height in pixels (default 20 for the mark — the same
 * height as the nav icons — and 32 for the lockup), so the logo can be scaled
 * wherever it is placed.
 */
const ICON_SRC = "/levyr-mark.png";
const ICON_WIDTH = 437;
const ICON_HEIGHT = 544;
const LOCKUP_SRC = "/levyr-wordmark.png";
const LOCKUP_WIDTH = 1104;
const LOCKUP_HEIGHT = 397;

interface LogoProps {
  expanded?: boolean;
  priority?: boolean;
  className?: string;
  /** Rendered height in pixels. Defaults to 20 for the mark and 32 for the lockup. */
  size?: number;
}

export function Logo({
  expanded = false,
  priority = false,
  className = "",
  size,
}: LogoProps) {
  const height = size ?? (expanded ? 32 : 20);

  return (
    <span className={`inline-flex shrink-0 items-center justify-center ${className}`}>
      <Image
        src={expanded ? LOCKUP_SRC : ICON_SRC}
        alt=""
        width={expanded ? LOCKUP_WIDTH : ICON_WIDTH}
        height={expanded ? LOCKUP_HEIGHT : ICON_HEIGHT}
        priority={priority}
        className="w-auto max-w-none"
        style={{ height }}
      />
    </span>
  );
}
