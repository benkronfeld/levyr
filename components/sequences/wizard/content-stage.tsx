"use client";

import Link from "next/link";
import { PlusIcon, Trash2Icon } from "lucide-react";

import type { ReactNode } from "react";

import { TemplateComposer } from "@/components/templates/template-composer";
import { WritingCheck } from "@/components/writing/writing-check";
import { hasTemplateBodyContent } from "@/lib/templates/body";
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
import { buildStepOverridePatch } from "@/lib/sequences/writing-apply";
import type { TemplateRow } from "@/lib/templates/types";
import { cn } from "@/lib/utils";

import { stepLabel, truncate } from "./wizard-utils";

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
      className={cn("rounded-sm", active && "bg-muted text-foreground")}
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
  disabled = false,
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
        const selectedTemplate =
          step.template_id === null
            ? null
            : (templates.find(
                (template) => template.id === step.template_id,
              ) ?? null);
        const overridden =
          step.subject_override !== null || step.body_override !== null;

        return (
          <section
            key={index}
            aria-labelledby={`step-heading-${index}`}
            className="rounded-lg border border-border bg-card"
          >
            <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border px-4 py-2.5">
              <h2
                id={`step-heading-${index}`}
                className="text-sm font-medium text-foreground"
              >
                {label}
              </h2>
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
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={SEQUENCE_STEP_DAYS_MAX}
                    value={step.days_after_previous}
                    disabled={disabled}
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
                    disabled={disabled}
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
                className="inline-flex rounded-md border border-border bg-muted p-0.5"
              >
                <ModeButton
                  active={mode === "template"}
                  disabled={disabled || templates.length === 0}
                  onClick={() => onStepModeChange(index, "template")}
                >
                  Template
                </ModeButton>
                <ModeButton
                  active={mode === "custom"}
                  disabled={disabled}
                  onClick={() => onStepModeChange(index, "custom")}
                >
                  Custom
                </ModeButton>
              </div>

              {mode === "template" ? (
                templates.length > 0 ? (
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <div className="flex min-h-8 items-center justify-between gap-2">
                        <Label htmlFor={`step-template-${index}`}>
                          Template
                        </Label>
                        {overridden ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={disabled}
                            onClick={() =>
                              onStepChange(index, {
                                subject_override: null,
                                body_override: null,
                              })
                            }
                          >
                            Reset to template
                          </Button>
                        ) : null}
                      </div>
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
                          disabled={disabled}
                        >
                          <SelectValue placeholder="Choose a template" />
                        </SelectTrigger>
                        <SelectContent>
                          {templates.map((template) => (
                            <SelectItem key={template.id} value={template.id}>
                              {template.name}
                              {template.subject !== null
                                ? ` — ${truncate(template.subject, 60)}`
                                : " — No subject"}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <WritingCheck
                      subject={
                        step.subject_override ??
                        selectedTemplate?.subject ??
                        ""
                      }
                      body={step.body_override ?? selectedTemplate?.body ?? ""}
                      disabled={disabled}
                      onApply={(patch) => {
                        const next = buildStepOverridePatch(
                          {
                            mode: "template",
                            templateSubject: selectedTemplate?.subject ?? null,
                            templateBody: selectedTemplate?.body ?? null,
                          },
                          patch,
                        );
                        if (Object.keys(next).length > 0) {
                          onStepChange(index, next);
                        }
                      }}
                    />
                    <TemplateComposer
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
                  <p className="text-sm text-muted-foreground">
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
                // Custom-only: clearing a template subject reverts to the
                // template's own subject on save, so the in-thread promise
                // holds only here.
                <div className="space-y-3">
                  <WritingCheck
                    subject={step.subject_override ?? ""}
                    body={step.body_override ?? ""}
                    disabled={disabled}
                    onApply={(patch) => {
                      const next = buildStepOverridePatch(
                        {
                          mode: "custom",
                          templateSubject: null,
                          templateBody: null,
                        },
                        patch,
                      );
                      if (Object.keys(next).length > 0) {
                        onStepChange(index, next);
                      }
                    }}
                  />
                  <TemplateComposer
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
                </div>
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
