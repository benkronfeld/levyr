"use client";

import Image from "next/image";
import { useBeastModeActive } from "./beast-mode";

/**
 * The supplied logo is a 2172x724 PNG (3:1) lockup: the caveman mark followed by
 * the "Gatherer" wordmark. The image always renders at 32px high (h-8), which
 * makes the full lockup 96px wide, so the mark never changes size. The wrapper
 * clips it to the caveman mark (24px) when the rail is collapsed and animates
 * its width open to 96px when the rail expands, sliding the wordmark into view.
 *
 * A second, all-orange copy of the lockup (`#FF5F1F` on transparency) is used
 * while Beast Mode is on, so no Gatherer blue is left in the shell.
 */
const LOGO_SRC = "/Gatherer%20Caveman%20Logo%20(1).png";
const LOGO_BEAST_SRC = "/beast/gatherer-logo-beast.png";

interface LogoProps {
  expanded?: boolean;
  priority?: boolean;
  className?: string;
}

export function Logo({ expanded = false, priority = false, className = "" }: LogoProps) {
  const beast = useBeastModeActive();

  return (
    <span
      className={`inline-flex h-8 shrink-0 overflow-hidden transition-[width] duration-300 ease-in-out ${
        expanded ? "w-24" : "w-6"
      } ${className}`}
    >
      <Image
        src={beast ? LOGO_BEAST_SRC : LOGO_SRC}
        alt=""
        width={2172}
        height={724}
        priority={priority}
        className="h-8 w-auto max-w-none shrink-0"
      />
    </span>
  );
}
