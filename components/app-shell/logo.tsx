import Image from "next/image";

/**
 * The supplied logo is a 2172x724 PNG (3:1), so the rendered height controls the
 * width. It stays small in the collapsed rail and grows when the rail expands.
 */
const LOGO_SRC = "/Gatherer%20Caveman%20Logo%20(1).png";

interface LogoProps {
  expanded?: boolean;
  priority?: boolean;
  className?: string;
}

export function Logo({ expanded = false, priority = false, className = "" }: LogoProps) {
  if (!expanded) {
    // The supplied PNG is the caveman + "Gatherer" lockup. The collapsed rail
    // shows the left-hand caveman mark only; the wordmark appears when expanded.
    return (
      <span className={`inline-flex h-8 w-6 shrink-0 overflow-hidden ${className}`}>
        <Image
          src={LOGO_SRC}
          alt=""
          width={2172}
          height={724}
          priority={priority}
          className="h-8 w-auto max-w-none"
        />
      </span>
    );
  }

  return (
    <Image
      src={LOGO_SRC}
      alt=""
      width={2172}
      height={724}
      priority={priority}
      className={`h-7 w-auto ${className}`}
    />
  );
}
