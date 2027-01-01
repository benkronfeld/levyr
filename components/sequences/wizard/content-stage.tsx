"use client";

import Link from "next/link";
import { PlusIcon, Trash2Icon } from "lucide-react";

import { useState, type ComponentProps } from "react";

import { TemplateComposer } from "@/components/templates/template-composer";
import { hasTemplateBodyContent } from "@/lib/templates/body";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  SEQUENCE_MAX_STEPS,
  SEQUENCE_STEP_DAYS_MAX,
} from "@/lib/sequences/schema";
import type { StepEditorValue } from "@/lib/sequences/steps";
import type { TemplateRow } from "@/lib/templates/types";
import { cn } from "@/lib/utils";

import { stepLabel } from "./wizard-utils";

export type StepMode = "template" | "custom";

const FOLLOW_UP_SUBJECT_PLACEHOLDER =
  "Leave blank to reply in the previous email's thread; a subject starts a new one";

interface ContentStageProps {
  steps: readonly StepEditorValue[];
  templates: readonly TemplateRow[];
  errors: readonly string[];
  /** Locks every step control while a save is in flight or unconfirmed. */
  disabled?: boolean;
  onStepChange: (position: number, patch: Partial<StepEditorValue>) => void;
  onStepModeChange: (position: number, mode: StepMode) => void;
  onAddFollowUp: () => void;
  onRemoveStep: (position: number) => void;
}

function ModeButton({
  active,
  className,
  ...props
}: ComponentProps<typeof Button> & { active: boolean }) {
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      aria-pressed={active}
      {...props}
      className={cn(
        "h-7 rounded-sm",
        active && "bg-accent text-foreground",
        className,
      )}
    />
  );
}

/** Stage 2: one card per step, template or embedded custom composer. */
export function ContentStage({
  steps,
  templates,
  errors,
  disabled = false,
  onStepChange,
  onStepModeChange,
  onAddFollowUp,
  onRemoveStep,
}: ContentStageProps) {
  const canAdd = steps.length < SEQUENCE_MAX_STEPS;
  // Which step's template pop-up is open. Held here because picking the
  // Template tab swaps the composer, and the pop-up must outlast that.
  const [picking, setPicking] = useState<number | null>(null);

  return (
    <div className="flex flex-col gap-4">
      {steps.map((step, index) => {
        const mode: StepMode =
          step.template_id !== null ? "template" : "custom";
        const label = stepLabel(index);
        const modeGroupLabel = `${label} content mode`;
        const selectedTemplate =
          step.template_id === null
            ? null
            : (templates.find(
                (template) => template.id === step.template_id,
              ) ?? null);
        const overridden =
          step.subject_override !== null || step.body_override !== null;
        const modeTabs = (
          <Popover
            open={!disabled && picking === index}
            onOpenChange={(open) => setPicking(open ? index : null)}
          >
            {/* As tall as the bar, so the pop-up ends on the body's line, and
                as wide as the two tabs, which gives the pop-up its width. */}
            <PopoverAnchor asChild>
              <div className="flex items-center self-stretch">
                <div
                  role="group"
                  aria-label={modeGroupLabel}
                  className="equal-row rounded-md border border-border p-0.5"
                >
                  <PopoverTrigger asChild>
                    <ModeButton
                      active={mode === "template"}
                      disabled={disabled || templates.length === 0}
                      onClick={() => {
                        if (mode !== "template") {
                          onStepModeChange(index, "template");
                        }
                      }}
                    >
                      Template
                    </ModeButton>
                  </PopoverTrigger>
                  <ModeButton
                    active={mode === "custom"}
                    disabled={disabled}
                    onClick={() => onStepModeChange(index, "custom")}
                  >
                    Custom
                  </ModeButton>
                </div>
              </div>
            </PopoverAnchor>
            <PopoverContent
              side="top"
              align="start"
              sideOffset={0}
              avoidCollisions={false}
              aria-label={`${label} template`}
              className="max-h-[248px] w-(--radix-popover-trigger-width) overflow-y-auto rounded-none py-2 pr-3 pl-3.5"
            >
              {templates.map((template) => {
                const chosen = template.id === step.template_id;
                return (
                  <button
                    key={template.id}
                    type="button"
                    aria-pressed={chosen}
                    title={template.name}
                    onClick={() => {
                      // Picking the one already in use keeps its edits.
                      if (!chosen) {
                        onStepChange(index, {
                          template_id: template.id,
                          subject_override: null,
                          body_override: null,
                        });
                      }
                      setPicking(null);
                    }}
                    className={cn(
                      "block h-8 w-full cursor-pointer truncate text-left text-sm outline-none hover:text-foreground focus-visible:text-foreground focus-visible:underline",
                      chosen ? "text-foreground" : "text-muted-foreground",
                    )}
                  >
                    {template.name}
                  </button>
                );
              })}
            </PopoverContent>
          </Popover>
        );

        return (
          <section
            key={index}
            aria-labelledby={`step-heading-${index}`}
          >
            <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border py-2.5">
              <h2
                id={`step-heading-${index}`}
                className="text-sm font-medium text-foreground"
              >
                {label}
              </h2>
              {/* In the heading row and no taller than its text, so nothing
                  below it moves when it comes or goes. */}
              {mode === "template" && overridden ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-5 px-2 text-xs"
                  disabled={disabled}
                  onClick={() =>
                    onStepChange(index, {
                      subject_override: null,
                      body_override: null,
                    })
                  }
                >
                  Reset
                </Button>
              ) : null}
              {index === 0 ? null : (
                <div className="ml-auto flex items-center gap-2">
                  <Label
                    htmlFor={`step-days-${index}`}
                    className="text-xs font-normal text-muted-foreground"
                  >
                    Days after previous
                  </Label>
                  <Input
                    id={`step-days-${index}`}
                    type="text"
                    inputMode="numeric"
                    maxLength={2}
                    // 0 stands for an emptied box until it is left.
                    value={step.days_after_previous || ""}
                    disabled={disabled}
                    onChange={(event) =>
                      onStepChange(index, {
                        days_after_previous: Math.min(
                          Number(event.target.value.replace(/\D/g, "")),
                          SEQUENCE_STEP_DAYS_MAX,
                        ),
                      })
                    }
                    onBlur={() => {
                      if (step.days_after_previous < 1) {
                        onStepChange(index, { days_after_previous: 1 });
                      }
                    }}
                    className="h-8 w-9 px-1.5 text-center tabular-nums md:text-sm"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-destructive hover:text-red-300 focus-visible:text-red-300"
                    disabled={disabled}
                    onClick={() => onRemoveStep(index)}
                  >
                    <Trash2Icon aria-hidden="true" />
                    Remove
                  </Button>
                </div>
              )}
            </header>

            <div className="space-y-3 py-4">
              {mode === "template" ? (
                templates.length > 0 ? (
                  <div className="space-y-3">
                    <TemplateComposer
                      barStart={modeTabs}
                      subject={
                        step.subject_override ??
                        selectedTemplate?.subject ??
                        ""
                      }
                      body={step.body_override ?? selectedTemplate?.body ?? ""}
                      disabled={disabled}
                      onSubjectChange={(value) =>
                        onStepChange(index, { subject_override: value })
                      }
                      onBodyChange={(value) =>
                        // An emptied composer serializes to "<p></p>"; fall
                        // back to the template body instead of saving a body
                        // that can never render.
                        onStepChange(index, {
                          body_override: hasTemplateBodyContent(value)
                            ? value
                            : null,
                        })
                      }
                    />
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-3">
                  {modeTabs}
                  <p className="text-sm text-muted-foreground">
                    No templates yet.{" "}
                    <Link
                      href="/sequences/templates/new"
                      className="text-brand underline"
                    >
                      Create a template
                    </Link>
                  </p>
                  </div>
                )
              ) : (
                // Custom-only: clearing a template subject reverts to the
                // template's own subject on save, so the in-thread promise
                // holds only here.
                <TemplateComposer
                  barStart={modeTabs}
                  subject={step.subject_override ?? ""}
                  body={step.body_override ?? ""}
                  subjectPlaceholder={
                    index > 0 ? FOLLOW_UP_SUBJECT_PLACEHOLDER : undefined
                  }
                  disabled={disabled}
                  onSubjectChange={(value) =>
                    onStepChange(index, {
                      subject_override: value === "" ? null : value,
                    })
                  }
                  onBodyChange={(value) =>
                    onStepChange(index, {
                      body_override: value === "" ? null : value,
                    })
                  }
                />
              )}
            </div>
          </section>
        );
      })}

      <div>
        <Button
          type="button"
          variant="outline"
          onClick={onAddFollowUp}
          disabled={disabled || !canAdd}
        >
          <PlusIcon aria-hidden="true" />
          Add follow-up
        </Button>
      </div>

      {errors.length > 0 ? (
        <div
          role="alert"
          className="text-sm text-destructive"
        >
          {errors.map((message, index) => (
            <p key={`${index}-${message}`}>{message}</p>
          ))}
        </div>
      ) : null}
    </div>
  );
}
