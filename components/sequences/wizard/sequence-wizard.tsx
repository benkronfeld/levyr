"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";

import { AudienceStage, type AudienceStageErrors } from "./audience-stage";
import { ContentStage, type StepMode } from "./content-stage";
import { PreviewStage } from "./preview-stage";
import { SettingsStage, type SettingsStageErrors } from "./settings-stage";
import { StageIndicator } from "./stage-indicator";
import {
  readAudienceClassification,
  readErrorCode,
  readJson,
  readSequenceId,
  stageIndex,
  toTimeInput,
  validateAudienceBasics,
  type WizardStage,
} from "./wizard-utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  friendlyApiErrorPayload,
  friendlyApiErrorResponse,
} from "@/lib/api/error-copy";
import type { MailboxPublic } from "@/lib/gmail/types";
import type { ListTree } from "@/lib/lists/types";
import {
  SEQUENCE_NAME_MAX,
  sequenceSettingsSchema,
} from "@/lib/sequences/schema";
import {
  appendStepMemory,
  removeStepMemory,
  switchStepMode,
  type StepModeMemory,
} from "@/lib/sequences/step-mode-memory";
import {
  appendFollowUp,
  blankStep,
  removeFollowUp,
  validateSteps,
  type StepEditorValue,
} from "@/lib/sequences/steps";
import type {
  AudienceClassification,
  SequenceDetail,
} from "@/lib/sequences/types";
import type { TemplateRow } from "@/lib/templates/types";

const GENERIC_ERROR = "Something went wrong. Try again.";
const DEFAULT_WINDOW_DAYS = [1, 2, 3, 4, 5];

export interface SequenceWizardProps {
  mode: "create" | "edit";
  listTree: ListTree;
  templates: TemplateRow[];
  mailboxes: MailboxPublic[];
  /** `settings.timezone` on create, the sequence's zone on edit. */
  defaultTimezone: string;
  /** Settings defaults for a new sequence's send window. */
  defaultWindowDays: number[];
  /** Postgres `time`, e.g. "09:00:00". */
  defaultWindowStart: string;
  /** Postgres `time`, e.g. "17:00:00". */
  defaultWindowEnd: string;
  /** Present only in edit mode. */
  sequence?: SequenceDetail;
}

/** One list's classification request: loading, ready, or failed. */
type ListClassificationState =
  | { listId: string; status: "loading" }
  | { listId: string; status: "error"; error: string }
  | { listId: string; status: "ready"; classification: AudienceClassification };

function initialSteps(sequence: SequenceDetail | undefined): StepEditorValue[] {
  if (sequence === undefined || sequence.steps.length === 0) {
    return [blankStep(0)];
  }
  return sequence.steps.map((step, index) => ({
    position: index,
    template_id: step.template_id,
    subject_override: step.subject_override,
    body_override: step.body_override,
    days_after_previous: step.days_after_previous,
  }));
}

/** As long as the `rocket-liftoff` animation in `globals.css`. */
const LIFTOFF_MS = 800;

/**
 * The four-stage sequence wizard. Stage state is local; `/new` creates the
 * draft on the first Audience continue and every later save targets that id.
 */
export function SequenceWizard({
  mode,
  listTree,
  templates,
  mailboxes,
  defaultTimezone,
  defaultWindowDays,
  defaultWindowStart,
  defaultWindowEnd,
  sequence,
}: SequenceWizardProps) {
  const router = useRouter();
  const saved = sequence?.sequence;

  const [stage, setStage] = useState<WizardStage>("audience");
  const [sequenceId, setSequenceId] = useState<string | null>(
    saved?.id ?? null,
  );

  const [name, setName] = useState(saved?.name ?? "");
  /** The list whose table is showing; one list at a time, People-style. */
  const [activeListId, setActiveListId] = useState<string | null>(
    saved?.audience_list_ids[0] ?? null,
  );
  /** Every list the user has opened; persisted as the audience lists. */
  const [visitedListIds, setVisitedListIds] = useState<string[]>(() => [
    ...new Set(saved?.audience_list_ids ?? []),
  ]);
  const [selectedLeadIds, setSelectedLeadIds] = useState<Set<string>>(
    () => new Set(saved?.audience_lead_ids ?? []),
  );

  const [classificationState, setClassificationState] =
    useState<ListClassificationState | null>(() => {
      const first = saved?.audience_list_ids[0];
      return first === undefined
        ? null
        : { listId: first, status: "loading" };
    });
  const [classificationNonce, setClassificationNonce] = useState(0);

  const [steps, setSteps] = useState<StepEditorValue[]>(() =>
    initialSteps(sequence),
  );
  /**
   * Client-only memory of each step's own custom content. Switching Custom →
   * Template remembers it, and Template → Custom restores it rather than
   * copying the template's text. It is never persisted and survives renders.
   */
  const stepModeMemory = useRef<StepModeMemory>([]);
  /**
   * Step deletions that have not been saved yet, in removal order, plus the
   * saved step count they refer to. Sent with the step save so the server can
   * remap per-recipient overrides instead of leaving them on the wrong step.
   */
  const removedStepPositions = useRef<number[]>([]);
  const savedStepCount = useRef(sequence?.steps.length ?? 0);
  /**
   * Idempotency key for the current batch of unsaved step edits. Reused on a
   * retry and replaced after a successful save, so the server remaps the
   * overrides once per batch even when the step count is unchanged.
   */
  const stepSaveId = useRef<string | null>(null);
  // One idempotency key per draft creation; a retry after a lost response
  // returns the same draft instead of creating a second one.
  const createClientToken = useRef<string | null>(null);
  /**
   * The payload of a failed step save, frozen for the retry. While it is set,
   * the Email-content controls are locked and Continue re-sends exactly this
   * payload with the same save id, so the id always identifies one immutable
   * payload — even if the failed attempt actually committed.
   */
  const pendingStepSave = useRef<{
    steps: StepEditorValue[];
    removedPositions: number[];
    stepCountBefore: number;
    saveId: string;
  } | null>(null);
  const [stepSaveUncertain, setStepSaveUncertain] = useState(false);

  const [mailboxId, setMailboxId] = useState<string | null>(
    saved?.mailbox_id ?? null,
  );
  const [windowDays, setWindowDays] = useState<number[]>(() => {
    const days = (saved?.window_days ?? defaultWindowDays).filter(
      (day) => day >= 1 && day <= 7,
    );
    const unique = [...new Set(days)].sort((left, right) => left - right);
    return unique.length > 0 ? unique : [...DEFAULT_WINDOW_DAYS];
  });
  const [windowStart, setWindowStart] = useState(() =>
    toTimeInput(saved?.window_start ?? defaultWindowStart),
  );
  const [windowEnd, setWindowEnd] = useState(() =>
    toTimeInput(saved?.window_end ?? defaultWindowEnd),
  );
  const [timezone, setTimezone] = useState(
    saved?.timezone ?? defaultTimezone,
  );

  const [audienceErrors, setAudienceErrors] = useState<AudienceStageErrors>(
    {},
  );
  const [stepErrors, setStepErrors] = useState<string[]>([]);
  const [settingsErrors, setSettingsErrors] = useState<SettingsStageErrors>(
    {},
  );
  const [locked, setLocked] = useState(false);

  const [audiencePending, setAudiencePending] = useState(false);
  const [contentPending, setContentPending] = useState(false);
  const [launchPending, setLaunchPending] = useState(false);
  const [launched, setLaunched] = useState(false);

  // Classify the active list. The response drives the People-style table; it
  // never changes the selection, which starts empty and only grows on an
  // explicit click. Loading/error states are scoped to their list, and the
  // handlers set the loading state before the request starts.
  useEffect(() => {
    if (activeListId === null) return;

    const controller = new AbortController();

    void (async () => {
      try {
        const response = await fetch("/api/sequences/audience", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({ list_ids: [activeListId] }),
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        if (!response.ok) {
          const error = await friendlyApiErrorResponse(
            response,
            GENERIC_ERROR,
          );
          if (controller.signal.aborted) return;
          setClassificationState({
            listId: activeListId,
            status: "error",
            error,
          });
          return;
        }

        const next = readAudienceClassification(await readJson(response));
        if (controller.signal.aborted) return;

        if (next === null) {
          setClassificationState({
            listId: activeListId,
            status: "error",
            error: GENERIC_ERROR,
          });
          return;
        }

        setClassificationState({
          listId: activeListId,
          status: "ready",
          classification: next,
        });
      } catch {
        if (!controller.signal.aborted) {
          setClassificationState({
            listId: activeListId,
            status: "error",
            error: GENERIC_ERROR,
          });
        }
      }
    })();

    return () => controller.abort();
  }, [activeListId, classificationNonce]);

  const classification =
    classificationState !== null &&
    classificationState.listId === activeListId &&
    classificationState.status === "ready"
      ? classificationState.classification
      : null;
  const classificationLoading =
    activeListId !== null &&
    classificationState !== null &&
    classificationState.listId === activeListId &&
    classificationState.status === "loading";
  const classificationError =
    classificationState !== null &&
    classificationState.listId === activeListId &&
    classificationState.status === "error"
      ? classificationState.error
      : null;

  const previewLeadIds = useMemo(
    () => [...selectedLeadIds],
    [selectedLeadIds],
  );

  function clearAudienceError(field: keyof AudienceStageErrors) {
    setAudienceErrors((current) => {
      if (!(field in current)) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  function clearSettingsError(field: keyof SettingsStageErrors) {
    setSettingsErrors((current) => {
      if (!(field in current)) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  function handleNameChange(value: string) {
    setName(value);
    clearAudienceError("name");
    clearAudienceError("form");
  }

  function handleChooseList(listId: string) {
    if (listId === activeListId) return;
    setClassificationState({ listId, status: "loading" });
    setVisitedListIds((current) =>
      current.includes(listId) ? current : [...current, listId],
    );
    setActiveListId(listId);
    clearAudienceError("audience");
    clearAudienceError("form");
  }

  function handleRetryClassification() {
    if (activeListId === null) return;
    setClassificationState({ listId: activeListId, status: "loading" });
    setClassificationNonce((value) => value + 1);
  }

  function handleSelectionChange(next: Set<string>) {
    setSelectedLeadIds(next);
    clearAudienceError("audience");
    clearAudienceError("form");
  }

  function handleStepChange(
    position: number,
    patch: Partial<StepEditorValue>,
  ) {
    setSteps((current) =>
      current.map((step, index) =>
        index === position ? { ...step, ...patch } : step,
      ),
    );
    setStepErrors([]);
  }

  function handleStepModeChange(position: number, nextMode: StepMode) {
    const step = steps[position];
    if (step === undefined) return;
    // With no templates, switching to Template would only clear custom content.
    if (nextMode === "template" && templates.length === 0) return;

    const result = switchStepMode(
      stepModeMemory.current,
      step,
      position,
      nextMode,
      templates[0]?.id ?? null,
    );
    if (result === null) return;

    stepModeMemory.current = result.memory;
    handleStepChange(position, result.patch);
  }

  function handleAddFollowUp() {
    stepModeMemory.current = appendStepMemory(
      stepModeMemory.current,
      steps.length,
    );
    setSteps((current) => appendFollowUp(current));
    setStepErrors([]);
  }

  function handleRemoveStep(position: number) {
    // The opener is never removable; removeFollowUp ignores the same range.
    if (position > 0 && position < steps.length) {
      removedStepPositions.current.push(position);
    }
    stepModeMemory.current = removeStepMemory(
      stepModeMemory.current,
      position,
      steps.length,
    );
    setSteps((current) => removeFollowUp(current, position));
    setStepErrors([]);
  }

  function handleMailboxChange(value: string | null) {
    setMailboxId(value);
    clearSettingsError("mailbox");
    clearSettingsError("form");
  }

  function handleToggleWindowDay(isoWeekday: number) {
    if (isoWeekday < 1 || isoWeekday > 7) return;
    setWindowDays((current) =>
      current.includes(isoWeekday)
        ? current.filter((day) => day !== isoWeekday)
        : [...current, isoWeekday].sort((a, b) => a - b),
    );
    clearSettingsError("windowDays");
    clearSettingsError("form");
  }

  function handleWindowStartChange(value: string) {
    setWindowStart(value);
    clearSettingsError("windowStart");
    clearSettingsError("form");
  }

  function handleWindowEndChange(value: string) {
    setWindowEnd(value);
    clearSettingsError("windowEnd");
    clearSettingsError("form");
  }

  function handleTimezoneChange(value: string) {
    setTimezone(value);
    clearSettingsError("timezone");
    clearSettingsError("form");
  }

  function goToPreviousStage() {
    switch (stage) {
      case "audience":
        router.push("/sequences");
        return;
      case "content":
        setStage("audience");
        return;
      case "preview":
        setStage("content");
        return;
      case "settings":
        setStage("preview");
        return;
    }
  }

  function handleStageSelect(next: WizardStage) {
    // A pending save owns the stage transition; don't let a backward tab
    // click race it (the success path advances to Preview).
    if (audiencePending || contentPending || launchPending) return;
    if (stageIndex(next) < stageIndex(stage)) setStage(next);
  }

  async function handleAudienceContinue() {
    const nextErrors: AudienceStageErrors = validateAudienceBasics(name);
    if (activeListId === null) {
      nextErrors.audience = "Choose a lead list.";
    } else if (selectedLeadIds.size === 0) {
      nextErrors.audience = "Choose at least one lead.";
    }
    setAudienceErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setAudiencePending(true);
    try {
      const audienceListIds = [
        ...new Set([
          ...visitedListIds,
          ...(activeListId === null ? [] : [activeListId]),
        ]),
      ];
      const body = {
        name: name.trim(),
        audience_list_ids: audienceListIds,
        audience_lead_ids: [...selectedLeadIds],
      };

      const response =
        sequenceId === null
          ? await fetch("/api/sequences", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Accept: "application/json",
              },
              body: JSON.stringify({
                ...body,
                client_token: (createClientToken.current ??=
                  crypto.randomUUID()),
              }),
            })
          : await fetch(`/api/sequences/${sequenceId}`, {
              method: "PATCH",
              headers: {
                "Content-Type": "application/json",
                Accept: "application/json",
              },
              body: JSON.stringify({
                name: body.name,
                audience_list_ids: body.audience_list_ids,
                audience_lead_ids: body.audience_lead_ids,
              }),
            });

      if (!response.ok) {
        setAudienceErrors({
          form: await friendlyApiErrorResponse(response, GENERIC_ERROR),
        });
        return;
      }

      if (sequenceId === null) {
        const createdId = readSequenceId(await readJson(response));
        if (createdId === null) {
          setAudienceErrors({ form: GENERIC_ERROR });
          return;
        }
        setSequenceId(createdId);
      }

      setStage("content");
    } catch {
      setAudienceErrors({ form: GENERIC_ERROR });
    } finally {
      setAudiencePending(false);
    }
  }

  async function handleContentContinue() {
    if (sequenceId === null) {
      setStepErrors(["Save the audience before continuing."]);
      return;
    }

    // A failed save freezes its payload. While it is uncertain, the controls
    // are locked and this path re-sends exactly the same steps, removals, and
    // save id, so a retry can never describe a different payload.
    const frozen = stepSaveUncertain ? pendingStepSave.current : null;

    let payload: {
      steps: StepEditorValue[];
      removedPositions: number[];
      stepCountBefore: number;
      saveId: string;
    };

    if (frozen !== null) {
      payload = frozen;
    } else {
      const result = validateSteps(
        steps,
        new Map(templates.map((template) => [template.id, template.subject])),
      );
      if (!result.ok) {
        setStepErrors(result.errors);
        return;
      }

      payload = {
        steps: result.steps,
        removedPositions: [...removedStepPositions.current],
        stepCountBefore: savedStepCount.current,
        saveId: stepSaveId.current ?? crypto.randomUUID(),
      };
      stepSaveId.current = payload.saveId;
      pendingStepSave.current = payload;
    }

    setContentPending(true);
    setStepErrors([]);
    try {
      const response = await fetch(`/api/sequences/${sequenceId}/steps`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          steps: payload.steps,
          removed_positions: payload.removedPositions,
          step_count_before: payload.stepCountBefore,
          step_save_id: payload.saveId,
        }),
      });

      if (!response.ok) {
        // Only these statuses prove the RPC rejected without committing. Any
        // other outcome (5xx, 408, a proxy error) is unknown: freeze the
        // payload so the retry is idempotent.
        const definiteRejection = [400, 401, 403, 404, 409].includes(
          response.status,
        );
        if (definiteRejection) {
          pendingStepSave.current = null;
          stepSaveId.current = null;
          setStepSaveUncertain(false);
        } else {
          setStepSaveUncertain(true);
        }
        setStepErrors([
          await friendlyApiErrorResponse(response, GENERIC_ERROR),
        ]);
        return;
      }

      setSteps(payload.steps);
      removedStepPositions.current = [];
      savedStepCount.current = payload.steps.length;
      stepSaveId.current = null;
      pendingStepSave.current = null;
      setStepSaveUncertain(false);
      setStage("preview");
    } catch {
      setStepSaveUncertain(true);
      setStepErrors([GENERIC_ERROR]);
    } finally {
      setContentPending(false);
    }
  }

  async function handleLaunch() {
    if (sequenceId === null) {
      setSettingsErrors({ form: "Save the audience before launching." });
      return;
    }

    const parsed = sequenceSettingsSchema.safeParse({
      name,
      mailbox_id: mailboxId,
      window_days: windowDays,
      window_start: windowStart,
      window_end: windowEnd,
      timezone,
    });

    if (!parsed.success) {
      const fields = parsed.error.flatten().fieldErrors;
      setSettingsErrors({
        mailbox: fields.mailbox_id?.[0],
        windowDays: fields.window_days?.[0],
        windowStart: fields.window_start?.[0],
        windowEnd: fields.window_end?.[0],
        timezone: fields.timezone?.[0],
      });
      return;
    }

    if (parsed.data.mailbox_id === null) {
      setSettingsErrors({
        mailbox: "Choose a sending mailbox before launching.",
      });
      return;
    }

    if (selectedLeadIds.size === 0) {
      setSettingsErrors({ form: "Choose at least one lead to enroll." });
      return;
    }

    setLaunchPending(true);
    setSettingsErrors({});

    try {
      const patchResponse = await fetch(`/api/sequences/${sequenceId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          name: parsed.data.name,
          mailbox_id: parsed.data.mailbox_id,
          window_days: parsed.data.window_days,
          window_start: parsed.data.window_start,
          window_end: parsed.data.window_end,
          timezone: parsed.data.timezone,
        }),
      });

      if (!patchResponse.ok) {
        const payload = await readJson(patchResponse);
        if (
          patchResponse.status === 409 &&
          readErrorCode(payload) === "sequence_not_draft"
        ) {
          setLocked(true);
          return;
        }
        setSettingsErrors({
          form: friendlyApiErrorPayload(payload, GENERIC_ERROR),
        });
        return;
      }

      const response = await fetch(`/api/sequences/${sequenceId}/launch`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ lead_ids: previewLeadIds }),
      });

      if (!response.ok) {
        const payload = await readJson(response);
        if (
          response.status === 409 &&
          readErrorCode(payload) === "sequence_not_draft"
        ) {
          setLocked(true);
          return;
        }
        setSettingsErrors({
          form: friendlyApiErrorPayload(payload, GENERIC_ERROR),
        });
        return;
      }

      // Let the rocket blast off before the page leaves.
      setLaunched(true);
      if (!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
        await new Promise((resolve) => setTimeout(resolve, LIFTOFF_MS));
      }
      router.push(`/sequences/${sequenceId}`);
      router.refresh();
    } catch {
      setSettingsErrors({ form: GENERIC_ERROR });
    } finally {
      setLaunchPending(false);
    }
  }

  const busy = audiencePending || contentPending || launchPending;

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-4">
      <h1 className="sr-only">
        {mode === "create" ? "New signal" : "Edit signal"}
      </h1>
      <div className="flex flex-wrap items-center justify-between gap-3 min-h-[3.0625rem] border-b border-border pb-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <Link
            href="/sequences"
            aria-label="Back to signals"
            className="-ml-1.5 inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
          >
            <ArrowLeftIcon className="size-4" aria-hidden="true" />
          </Link>
          <div className="min-w-0 flex-1">
            <Input
              aria-label="Signal name"
              value={name}
              onChange={(event) => handleNameChange(event.target.value)}
              placeholder="Signal name"
              maxLength={SEQUENCE_NAME_MAX}
              autoComplete="off"
              aria-invalid={audienceErrors.name !== undefined}
              aria-describedby={
                audienceErrors.name === undefined
                  ? undefined
                  : "sequence-name-error"
              }
              className="h-7 w-full max-w-md rounded-sm border-0 px-1 text-lg font-medium tracking-tight text-foreground shadow-none hover:bg-accent focus-visible:bg-accent focus-visible:ring-0 md:text-lg"
            />
            {audienceErrors.name === undefined ? null : (
              <p
                id="sequence-name-error"
                className="px-1 pt-1 text-xs text-destructive"
              >
                {audienceErrors.name}
              </p>
            )}
          </div>
        </div>
        <span className="rounded-sm bg-amber-200 px-2 py-0.5 text-xs font-medium text-black">
          Draft
        </span>
      </div>

      <StageIndicator stage={stage} onSelect={handleStageSelect} />

      {stage === "audience" ? (
        <AudienceStage
          errors={audienceErrors}
          listTree={listTree}
          activeListId={activeListId}
          onChooseList={handleChooseList}
          classification={classification}
          classificationLoading={classificationLoading}
          classificationError={classificationError}
          onRetryClassification={handleRetryClassification}
          selectedLeadIds={selectedLeadIds}
          onSelectionChange={handleSelectionChange}
        />
      ) : null}

      {stage === "content" ? (
        <ContentStage
          steps={steps}
          templates={templates}
          errors={stepErrors}
          disabled={contentPending || stepSaveUncertain}
          onStepChange={handleStepChange}
          onStepModeChange={handleStepModeChange}
          onAddFollowUp={handleAddFollowUp}
          onRemoveStep={handleRemoveStep}
        />
      ) : null}

      {stage === "preview" && sequenceId !== null ? (
        <PreviewStage sequenceId={sequenceId} leadIds={previewLeadIds} />
      ) : null}

      {stage === "settings" && sequenceId !== null ? (
        <SettingsStage
          mailboxes={mailboxes}
          mailboxId={mailboxId}
          onMailboxChange={handleMailboxChange}
          windowDays={windowDays}
          onToggleWindowDay={handleToggleWindowDay}
          windowStart={windowStart}
          onWindowStartChange={handleWindowStartChange}
          windowEnd={windowEnd}
          onWindowEndChange={handleWindowEndChange}
          timezone={timezone}
          onTimezoneChange={handleTimezoneChange}
          audienceCount={selectedLeadIds.size}
          stepCount={steps.length}
          errors={settingsErrors}
          locked={locked}
          sequenceId={sequenceId}
          onLaunch={handleLaunch}
          launchPending={launchPending}
          launched={launched}
        />
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
        <div className="flex items-center gap-3 *:min-w-28">
          <Button
            type="button"
            variant="outline"
            onClick={goToPreviousStage}
            disabled={busy}
          >
            {stage === "audience" ? "Cancel" : "Back"}
          </Button>
        </div>

        {stage === "audience" ? (
          <Button
            type="button"
            variant="brand"
            className="min-w-28"
            onClick={handleAudienceContinue}
            disabled={audiencePending}
          >
            {audiencePending ? "Saving…" : "Continue"}
          </Button>
        ) : null}

        {stage === "content" ? (
          <Button
            type="button"
            variant="brand"
            className="min-w-28"
            onClick={handleContentContinue}
            disabled={contentPending}
          >
            {contentPending
              ? "Saving…"
              : stepSaveUncertain
                ? "Retry save"
                : "Continue"}
          </Button>
        ) : null}

        {stage === "preview" ? (
          <Button
            type="button"
            variant="brand"
            className="min-w-28"
            onClick={() => setStage("settings")}
          >
            Continue
          </Button>
        ) : null}
      </div>
    </div>
  );
}
