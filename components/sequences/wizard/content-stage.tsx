"use client";

import Link from "next/link";
import { PlusIcon, Trash2Icon } from "lucide-react";

import type { ReactNode } from "react";

import { TemplateComposer } from "@/components/templates/template-composer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  SEQUENCE_MAX_STEPS,
  SEQUENCE_STEP_DAYS_MAX,
} from "@/lib/sequences/schema";
import type { StepEditorValue } from "@/lib/sequences/steps";
import type { TemplateRow } from "@/lib/templates/types";
import { cn } from "@/lib/utils";

import { stepLabel, truncate } from "./wizard-utils";

export type StepMode = "template" | "custom";

interface ContentStageProps {
  steps: readonly StepEditorValue[];
  templates: readonly TemplateRow[];
  errors: readonly string[];
  onStepChange: (position: number, patch: Partial<StepEditorValue>) => void;
  onStepModeChange: (position: number, mode: StepMode) => void;
  onAddFollowUp: () => void;
  onRemoveStep: (position: number) => void;
}

function ModeButton({
  active,
  onClick,
  disabled = false,
  children,
}: {
  active: boolean;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <Button
      type="button"
      size="sm"
      variant={active ? "secondary" : "ghost"}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn("rounded-sm", active && "bg-gray-200 text-black")}
    >
      {children}
    </Button>
  );
}

/** Stage 2: one card per step, template or embedded custom composer. */
export function ContentStage({
  steps,
  templates,
  errors,
  onStepChange,
  onStepModeChange,
  onAddFollowUp,
  onRemoveStep,
}: ContentStageProps) {
  const canAdd = steps.length < SEQUENCE_MAX_STEPS;

  return (
    <div className="flex flex-col gap-4">
      {steps.map((step, index) => {
        const mode: StepMode =
          step.template_id !== null ? "template" : "custom";
        const label = stepLabel(index);
        const modeGroupLabel = `${label} content mode`;

        return (
          <section
            key={index}
            aria-labelledby={`step-heading-${index}`}
            className="rounded-lg border border-gray-200 bg-white"
          >
            <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-gray-200 px-4 py-2.5">
              <h2
                id={`step-heading-${index}`}
                className="text-sm font-medium text-black"
              >
                {label}
              </h2>
              {index === 0 ? (
                <span className="text-xs text-gray-500">
                  Sends first, as soon as the sequence launches.
                </span>
              ) : (
                <div className="ml-auto flex items-center gap-2">
                  <Label
                    htmlFor={`step-days-${index}`}
                    className="text-xs font-normal text-gray-600"
                  >
                    Days after previous
                  </Label>
                  <Input
                    id={`step-days-${index}`}
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={SEQUENCE_STEP_DAYS_MAX}
                    value={step.days_after_previous}
                    onChange={(event) =>
                      onStepChange(index, {
                        days_after_previous:
                          event.target.value === ""
                            ? 0
                            : Number(event.target.value),
                      })
                    }
                    className="h-8 w-20 tabular-nums"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-destructive hover:text-destructive"
                    onClick={() => onRemoveStep(index)}
                  >
                    <Trash2Icon aria-hidden="true" />
                    Remove
                  </Button>
                </div>
              )}
            </header>

            <div className="space-y-3 p-4">
              <div
                role="group"
                aria-label={modeGroupLabel}
                className="inline-flex rounded-md border border-gray-200 bg-gray-50 p-0.5"
              >
                <ModeButton
                  active={mode === "template"}
                  disabled={templates.length === 0}
                  onClick={() => onStepModeChange(index, "template")}
                >
                  Template
                </ModeButton>
                <ModeButton
                  active={mode === "custom"}
                  onClick={() => onStepModeChange(index, "custom")}
                >
                  Custom
                </ModeButton>
              </div>

              {mode === "template" ? (
                templates.length > 0 ? (
                  <div className="space-y-1.5">
                    <Label htmlFor={`step-template-${index}`}>Template</Label>
                    <Select
                      value={step.template_id ?? undefined}
                      onValueChange={(value) =>
                        onStepChange(index, {
                          template_id: value,
                          subject_override: null,
                          body_override: null,
                        })
                      }
                    >
                      <SelectTrigger
                        id={`step-template-${index}`}
                        className="w-full max-w-xl"
                      >
                        <SelectValue placeholder="Choose a template" />
                      </SelectTrigger>
                      <SelectContent>
                        {templates.map((template) => (
                          <SelectItem key={template.id} value={template.id}>
                            {template.name} — {truncate(template.subject, 60)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : (
                  <p className="text-sm text-gray-600">
                    No templates yet.{" "}
                    <Link
                      href="/sequences/templates/new"
                      className="text-brand underline"
                    >
                      Create a template
                    </Link>{" "}
                    or switch this step to Custom.
                  </p>
                )
              ) : (
                <TemplateComposer
                  subject={step.subject_override ?? ""}
                  body={step.body_override ?? ""}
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
          disabled={!canAdd}
        >
          <PlusIcon aria-hidden="true" />
          Add follow-up
        </Button>
        <p className="mt-1.5 text-xs text-gray-500">
          {steps.length} of {SEQUENCE_MAX_STEPS} steps used.
        </p>
      </div>

      {errors.length > 0 ? (
        <div
          role="alert"
          className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          <p className="font-medium">Fix these before continuing:</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {errors.map((message, index) => (
              <li key={`${index}-${message}`}>{message}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
