"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Ref,
} from "react";
import { createPortal } from "react-dom";
import { RocketIcon } from "lucide-react";

import type { ProgressStage } from "@/lib/progress/stages";

/** How quickly the bar creeps toward the next step while one is running. */
const EASE_MS = 9_000;
/** How softly the rocket catches up, so a new step is a glide, not a jump. */
const GLIDE_MS = 450;

/**
 * The loading bar for Find contact and Find company. The step shown is the one
 * the server says it is on; within a step the bar creeps toward the next and
 * never reaches it early. The rocket rides the leading edge.
 */
export function RocketProgress({
  stage,
  rocketRef,
}: {
  stage: ProgressStage;
  /** Where the rocket is, so a failed search can drop it from there. */
  rocketRef?: Ref<HTMLDivElement>;
}) {
  const [value, setValue] = useState(stage.from);

  // Moved every frame: timed steps with CSS transitions stop and start.
  useEffect(() => {
    const started = performance.now();
    let previous = started;
    let frame = requestAnimationFrame(function advance(now) {
      const eased = 1 - Math.exp(-Math.max(0, now - started) / EASE_MS);
      const target = stage.from + (stage.to - stage.from) * eased;
      const share = 1 - Math.exp(-Math.max(0, now - previous) / GLIDE_MS);
      previous = now;
      // Never backwards, even if a step is skipped or repeated.
      setValue((current) => current + Math.max(0, target - current) * share);
      frame = requestAnimationFrame(advance);
    });
    return () => cancelAnimationFrame(frame);
  }, [stage]);

  // The rocket (1.25rem) stays inside the bar from 0% to 100%.
  const trailWidth = `calc(${value}% - ${value / 100} * 1.25rem + 0.375rem)`;

  return (
    // As tall as a button, so it sits level with the buttons beside it.
    <div className="w-full">
      <p role="status" className="truncate text-xs leading-4 text-muted-foreground">
        {stage.label}
      </p>
      <div
        role="progressbar"
        aria-label={stage.label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(value)}
        className="relative h-5 w-full"
      >
        <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-muted" />
        <div
          className="absolute top-1/2 left-0 h-1.5 -translate-y-1/2 rounded-full bg-[#6d4aff]"
          style={{ width: trailWidth }}
        />
        {/* A track one rocket short of the bar, slid by its own width: a
            transform moves between pixels, where `left` would step. */}
        <div
          className="absolute top-0 left-0 w-[calc(100%-1.25rem)] will-change-transform"
          style={{ transform: `translateX(${value}%)` }}
        >
          <div ref={rocketRef} className="size-5">
            {/* The launch button's icon, filled. It points up and to the
                right, so it is turned to fly along the bar. */}
            <RocketIcon
              aria-hidden="true"
              fill="currentColor"
              className="size-5 rotate-45 text-white"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

const FALL_MS = 1_100;
/** Tips nose down, then drops off the bottom. The icon points up and to the
    right, so 135deg points it down. */
const FALL: Keyframe[] = [
  { transform: "translateY(0) rotate(45deg)", easing: "ease-out" },
  {
    transform: "translateY(-12px) rotate(90deg)",
    offset: 0.25,
    easing: "cubic-bezier(0.5, 0, 1, 0.6)",
  },
  { transform: "translateY(100vh) rotate(135deg)", opacity: 0 },
];

/**
 * A failed search's rocket: it leaves the bar, drops past the dialog to the
 * bottom of the screen and is gone. Call `drop` while the bar is still shown.
 */
export function useRocketFall() {
  const rocketRef = useRef<HTMLDivElement>(null);
  const [from, setFrom] = useState<{ x: number; y: number } | null>(null);

  function drop() {
    const box = rocketRef.current?.getBoundingClientRect();
    if (box) setFrom({ x: box.left, y: box.top });
  }

  // Animated here, not by a stylesheet class, so the rocket can never be left
  // sitting on screen by styles that have not loaded. A stable callback, so a
  // re-render does not restart the fall.
  const fall = useCallback((rocket: HTMLDivElement | null) => {
    if (rocket === null) return;
    const gone = () => setFrom(null);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const animation = rocket.animate(FALL, {
      duration: reduced.matches ? 1 : FALL_MS,
      fill: "forwards",
    });
    animation.onfinish = gone;
    return () => animation.cancel();
  }, []);

  // On the page itself, so the dialog's edges do not clip it.
  const falling =
    from === null
      ? null
      : createPortal(
          <div
            ref={fall}
            aria-hidden="true"
            className="pointer-events-none fixed z-[100]"
            style={{ left: from.x, top: from.y }}
          >
            <RocketIcon fill="currentColor" className="size-5 text-white" />
          </div>,
          document.body,
        );

  return { rocketRef, drop, falling };
}
