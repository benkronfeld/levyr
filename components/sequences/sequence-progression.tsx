import { progressionSegments } from "@/lib/sequences/progression";
import type { SequenceProgression } from "@/lib/sequences/types";

/**
 * Segmented step bar for the all-sequences table: one segment per step, each
 * filled by the share of that section's emails that have been sent. When every
 * segment is full the sequence reads Finished.
 */
export function SequenceProgressionBar({
  progression,
}: {
  progression: SequenceProgression;
}) {
  if (progression.steps.length === 0) {
    return (
      <span className="text-sm text-muted-foreground/80" title="No steps yet">
        —
      </span>
    );
  }

  const total = progression.total_messages;
  const sent = Math.min(progression.sent_messages, total);
  const percents = progressionSegments(progression);
  const label =
    total === 0
      ? "No emails sent yet"
      : `${sent} of ${total} ${total === 1 ? "email" : "emails"} sent`;
  // Levyr blue while underway; green once every created message has gone out.
  const fillClass = progression.complete ? "bg-emerald-500" : "bg-brand";

  // A zero-message bar has no valid aria-valuemax, so it keeps only the label.
  const progressProps =
    total > 0
      ? {
          role: "progressbar" as const,
          "aria-valuemin": 0,
          "aria-valuemax": total,
          "aria-valuenow": sent,
        }
      : {};

  return (
    <div
      {...progressProps}
      aria-label={label}
      title={label}
      className="flex w-28 items-center gap-0.5"
    >
      {progression.steps.map((step, index) => {
        const percent = percents[index] ?? 0;

        return (
          <span
            key={step.position}
            className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"
          >
            <span
              className={`block h-full rounded-full ${fillClass}`}
              style={{ width: `${percent}%` }}
            />
          </span>
        );
      })}
    </div>
  );
}
