import type { SequenceStepSummary } from "@/lib/sequences/types";

/** "Opener" for position 0, otherwise "Follow-up N". */
function stepLabel(position: number): string {
  return position === 0 ? "Opener" : `Follow-up ${position}`;
}

function waitLabel(step: SequenceStepSummary): string {
  if (step.position === 0) return "Sends first";

  const days = step.days_after_previous;
  return `${days} day${days === 1 ? "" : "s"} after previous`;
}

/**
 * The sequence's step timeline: what sends when, with the template name when
 * the step uses one. Email content lives in the wizard preview, so nothing
 * here renders a message.
 */
export function SequenceSteps({
  steps,
}: {
  steps: readonly SequenceStepSummary[];
}) {
  if (steps.length === 0) {
    return <p className="text-sm text-muted-foreground">No steps yet.</p>;
  }

  return (
    // Inset by the dot's overhang, so the dot starts on the page's left edge.
    <ol className="mt-3 ml-1 space-y-3 border-l border-border pl-4">
      {steps.map((step) => (
        <li key={step.id} className="relative">
          <span
            aria-hidden="true"
            className="absolute top-1.5 -left-[1.3125rem] size-2 rounded-full bg-muted-foreground/40"
          />
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm">
            <span className="font-medium text-foreground">
              {stepLabel(step.position)}
            </span>
            {step.template_name !== null ? (
              <span className="min-w-0 truncate text-muted-foreground">
                {step.template_name}
              </span>
            ) : null}
            <span className="w-full text-xs text-muted-foreground">
              {waitLabel(step)}
            </span>
          </div>
        </li>
      ))}
    </ol>
  );
}
