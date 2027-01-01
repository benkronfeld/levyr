import { RocketIcon } from "lucide-react";

import { cn } from "@/lib/utils";

/** As long as the `rocket-liftoff` animation in `globals.css`. */
const LIFTOFF_MS = 800;

/** Resolves once the rocket is back, for a button that goes away on success. */
export function liftoff(): Promise<void> {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return Promise.resolve();
  }
  return new Promise((resolve) => setTimeout(resolve, LIFTOFF_MS));
}

/**
 * A send button's rocket, which blasts off each time `flight` goes up and comes
 * back to its place. Still at 0, and under reduced motion.
 */
export function SendRocket({ flight }: { flight: number }) {
  return (
    // Slightly larger than the icon, to leave room for the rumble.
    <span
      aria-hidden="true"
      className="-m-0.5 flex size-5 items-center justify-center overflow-hidden"
    >
      <RocketIcon
        // A new element each time, so the animation starts over.
        key={flight}
        className={cn("size-4", flight > 0 && "rocket-liftoff")}
      />
    </span>
  );
}
