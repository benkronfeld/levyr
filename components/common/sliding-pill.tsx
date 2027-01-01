import { cn } from "@/lib/utils";

/**
 * The white tab of a segmented control. It is a white copy of the whole row,
 * with black labels, clipped to the active tab. The clip is what slides, so a
 * letter turns black exactly as the edge passes over it.
 *
 * Put it beside the tab list, inside a positioned box of the same size, and
 * give `itemClassName` whatever sizes the real tabs.
 */
export function SlidingPill({
  pill,
  labels,
  itemClassName,
}: {
  pill: { left: number; width: number } | null;
  labels: readonly string[];
  itemClassName: string;
}) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-20 flex bg-foreground font-medium text-black transition-[clip-path] duration-200 ease-out motion-reduce:transition-none"
      style={{
        clipPath:
          pill === null
            ? "inset(0 100% 0 0 round 0.5rem)"
            : `inset(0 calc(100% - ${pill.left + pill.width}px) 0 ${pill.left}px round 0.5rem)`,
      }}
    >
      {labels.map((label) => (
        <span
          key={label}
          className={cn(
            "flex items-center justify-center whitespace-nowrap",
            itemClassName,
          )}
        >
          {label}
        </span>
      ))}
    </div>
  );
}
