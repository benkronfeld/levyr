"use client";

import Image from "next/image";

/**
 * White and purple Levyr artwork on transparency, for the dark theme:
 * - `/levyr-mark.png` (542x542) is the square mark, shown when only the icon is
 *   wanted (`expanded={false}`).
 * - `/levyr-wordmark.png` (1094x352) is the mark plus the "Levyr" wordmark. Its
 *   capitals (and the mark, which matches them) sit on the image's centre and
 *   are 224/352 of its height; the room below is the "y" tail, mirrored above.
 *
 * `size` sets the rendered height in pixels (default 20 for the mark — the same
 * height as the nav icons — and 32 for the lockup), so the logo can be scaled
 * wherever it is placed.
 */
const ICON_SRC = "/levyr-mark.png";
const ICON_WIDTH = 542;
const ICON_HEIGHT = 542;
const LOCKUP_SRC = "/levyr-wordmark.png";
const LOCKUP_WIDTH = 1094;
const LOCKUP_HEIGHT = 352;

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
