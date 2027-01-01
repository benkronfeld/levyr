"use client";

import { ChevronRightIcon, CheckIcon } from "lucide-react";

import { cn } from "@/lib/utils";

import {
  WIZARD_STAGES,
  stageIndex,
  type WizardStage,
} from "./wizard-utils";

interface StageIndicatorProps {
  stage: WizardStage;
  /** Earlier stages only; future stages stay disabled until reached. */
  onSelect: (stage: WizardStage) => void;
}

/** Numbered wizard progress with `aria-current="step"` on the active stage. */
export function StageIndicator({ stage, onSelect }: StageIndicatorProps) {
  const currentIndex = stageIndex(stage);

  return (
    <nav
      aria-label="Signal wizard stages"
      className="border-b border-border pb-3"
    >
      <ol className="flex items-center gap-1 overflow-x-auto pb-1">
        {WIZARD_STAGES.map((entry, index) => {
          const isCurrent = index === currentIndex;
          const isComplete = index < currentIndex;
          const isFuture = index > currentIndex;

          return (
            <li key={entry.id} className="flex shrink-0 items-center gap-1">
              {index > 0 ? (
                <ChevronRightIcon
                  aria-hidden="true"
                  className="size-4 text-muted-foreground/60"
                />
              ) : null}
              <button
                type="button"
                onClick={() => onSelect(entry.id)}
                disabled={isFuture}
                aria-current={isCurrent ? "step" : undefined}
                className={cn(
                  "flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors",
                  // The first circle starts where the page's content does.
                  index === 0 && "pl-0",
                  isFuture
                    ? "cursor-not-allowed text-muted-foreground/80"
                    : "text-muted-foreground hover:text-foreground",
                  isCurrent && "text-foreground",
                )}
              >
                <span
                  className={cn(
                    "flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-medium",
                    isCurrent
                      ? "border-brand bg-brand text-black"
                      : isComplete
                        ? "border-brand/40 bg-brand/10 text-brand"
                        : "border-border bg-card text-muted-foreground",
                  )}
                >
                  {isComplete ? (
                    <CheckIcon aria-hidden="true" className="size-3.5" />
                  ) : (
                    index + 1
                  )}
                </span>
                <span className={cn(isCurrent && "font-medium")}>
                  {entry.label}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
