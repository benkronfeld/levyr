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
  eligibleEntries,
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
import {
  friendlyApiErrorPayload,
  friendlyApiErrorResponse,
} from "@/lib/api/error-copy";
import type { MailboxPublic } from "@/lib/gmail/types";
import type { ListTree } from "@/lib/lists/types";
import { sequenceSettingsSchema } from "@/lib/sequences/schema";
import {
  appendFollowUp,
  blankStep,
  removeFollowUp,
  validateSteps,
  type StepEditorValue,
} from "@/lib/sequences/steps";
import type {
  AudienceBucket,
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
  /** Present only in edit mode. */
  sequence?: SequenceDetail;
}

interface DirtyFlags {
  audience: boolean;
  content: boolean;
  settings: boolean;
}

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
  sequence,
}: SequenceWizardProps) {
  const router = useRouter();
  const saved = sequence?.sequence;

  const [stage, setStage] = useState<WizardStage>("audience");
  const [sequenceId, setSequenceId] = useState<string | null>(
    saved?.id ?? null,
  );

  const [name, setName] = useState(saved?.name ?? "");
  const [category, setCategory] = useState(saved?.category ?? "");
  const [listIds, setListIds] = useState<string[]>(
    () => [...(saved?.audience_list_ids ?? [])],
  );
  const [selectedLeadIds, setSelectedLeadIds] = useState<Set<string>>(
    () => new Set(saved?.audience_lead_ids ?? []),
  );

  const [classification, setClassification] =
    useState<AudienceClassification | null>(null);
  const [classificationLoading, setClassificationLoading] = useState(
    () => (saved?.audience_list_ids.length ?? 0) > 0,
  );
  const [classificationError, setClassificationError] = useState<string | null>(
    null,
  );
  const [classificationNonce, setClassificationNonce] = useState(0);
  const selectionInitialized = useRef(false);
  const lastClassifiedListKey = useRef<string | null>(null);

  const [steps, setSteps] = useState<StepEditorValue[]>(() =>
    initialSteps(sequence),
  );

  const [mailboxId, setMailboxId] = useState<string | null>(
    saved?.mailbox_id ?? null,
  );
  const [windowDays, setWindowDays] = useState<number[]>(() => {
    const savedDays = (saved?.window_days ?? DEFAULT_WINDOW_DAYS).filter(
      (day) => day >= 1 && day <= 5,
    );
    return savedDays.length > 0 ? savedDays : [...DEFAULT_WINDOW_DAYS];
  });
  const [windowStart, setWindowStart] = useState(() =>
    toTimeInput(saved?.window_start ?? "09:00"),
  );
  const [windowEnd, setWindowEnd] = useState(() =>
    toTimeInput(saved?.window_end ?? "17:00"),
  );
  const [timezone, setTimezone] = useState(
    saved?.timezone ?? defaultTimezone,
  );
  const [includeOptout, setIncludeOptout] = useState(
    saved?.include_optout ?? false,
  );

  const [dirty, setDirty] = useState<DirtyFlags>(() => ({
    audience: mode === "create",
    content: mode === "create" || (sequence?.steps.length ?? 0) === 0,
    settings: false,
  }));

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

  // Classify the selected lists, debounced, and reset the per-lead selection
  // to every selectable lead whenever the list set changes.
  useEffect(() => {
    if (listIds.length === 0) return;

    const controller = new AbortController();
    const listKey = listIds.join(",");

    const timer = setTimeout(() => {
      setClassification(null);
      setClassificationError(null);
      setClassificationLoading(true);

      void (async () => {
        try {
          const response = await fetch("/api/sequences/audience", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Accept: "application/json",
            },
            body: JSON.stringify({ list_ids: listIds }),
            signal: controller.signal,
          });

          if (controller.signal.aborted) return;

          if (!response.ok) {
            setClassificationError(
              await friendlyApiErrorResponse(response, GENERIC_ERROR),
            );
            setClassificationLoading(false);
            return;
          }

          const next = readAudienceClassification(await readJson(response));
          if (controller.signal.aborted) return;

          if (next === null) {
            setClassificationError(GENERIC_ERROR);
            setClassificationLoading(false);
            return;
          }

          setClassification(next);

          const eligible = new Set(
            [...next.buckets.included, ...next.buckets.warned].map(
              (entry) => entry.lead.id,
            ),
          );

          // Decide outside the updater: React invokes updaters twice in
          // Strict Mode, and mutating refs inside one would see the first
          // pass's mutation on the second and drop the default selection.
          const firstClassification = !selectionInitialized.current;
          const listChanged = lastClassifiedListKey.current !== listKey;
          selectionInitialized.current = true;
          lastClassifiedListKey.current = listKey;

          setSelectedLeadIds((current) => {
            const kept = [...current].filter((id) => eligible.has(id));

            // Before any classification result, keep a restored draft's
            // per-lead selection when it still has eligible leads; otherwise
            // start with every selectable lead.
            if (firstClassification) {
              return new Set(kept.length > 0 ? kept : eligible);
            }

            // A new list set defaults to every selectable lead; a retry of the
            // same lists preserves the user's per-lead selection.
            return listChanged ? new Set(eligible) : new Set(kept);
          });

          setClassificationLoading(false);
        } catch {
          if (!controller.signal.aborted) {
            setClassificationError(GENERIC_ERROR);
            setClassificationLoading(false);
          }
        }
      })();
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [listIds, classificationNonce]);

  const previewLeadIds = useMemo(
    () => [...selectedLeadIds],
    [selectedLeadIds],
  );

  function markDirty(flag: keyof DirtyFlags) {
    setDirty((current) =>
      current[flag] ? current : { ...current, [flag]: true },
    );
  }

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
    markDirty("audience");
    clearAudienceError("name");
    clearAudienceError("form");
  }

  function handleCategoryChange(value: string) {
    setCategory(value);
    markDirty("audience");
    clearAudienceError("category");
    clearAudienceError("form");
  }

  function handleToggleList(listId: string) {
    const next = listIds.includes(listId)
      ? listIds.filter((id) => id !== listId)
      : [...listIds, listId];
    setListIds(next);
    if (next.length === 0) {
      setClassification(null);
      setClassificationError(null);
      setClassificationLoading(false);
      setSelectedLeadIds(new Set());
    } else {
      setClassificationLoading(true);
    }
    markDirty("audience");
    clearAudienceError("audience");
    clearAudienceError("form");
  }

  function handleToggleLead(leadId: string) {
    setSelectedLeadIds((current) => {
      const next = new Set(current);
      if (next.has(leadId)) next.delete(leadId);
      else next.add(leadId);
      return next;
    });
    markDirty("audience");
    clearAudienceError("audience");
  }

  function handleSetGroupSelection(bucket: AudienceBucket, selected: boolean) {
    if (classification === null) return;
    const entries = eligibleEntries(bucket, classification.buckets[bucket]);
    setSelectedLeadIds((current) => {
      const next = new Set(current);
      for (const entry of entries) {
        if (selected) next.add(entry.lead.id);
        else next.delete(entry.lead.id);
      }
      return next;
    });
    markDirty("audience");
    clearAudienceError("audience");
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
    markDirty("content");
    setStepErrors([]);
  }

  function handleStepModeChange(position: number, nextMode: StepMode) {
    if (nextMode === "template") {
      // With no templates, switching modes would only clear custom content.
      if (templates.length === 0) return;
      handleStepChange(position, {
        template_id: templates[0]?.id ?? null,
        subject_override: null,
        body_override: null,
      });
      return;
    }
    handleStepChange(position, { template_id: null });
  }

  function handleAddFollowUp() {
    setSteps((current) => appendFollowUp(current));
    markDirty("content");
    setStepErrors([]);
  }

  function handleRemoveStep(position: number) {
    setSteps((current) => removeFollowUp(current, position));
    markDirty("content");
    setStepErrors([]);
  }

  function handleMailboxChange(value: string | null) {
    setMailboxId(value);
    markDirty("settings");
    clearSettingsError("mailbox");
    clearSettingsError("form");
  }

  function handleToggleWindowDay(isoWeekday: number) {
    if (isoWeekday > 5) return;
    setWindowDays((current) =>
      current.includes(isoWeekday)
        ? current.filter((day) => day !== isoWeekday)
        : [...current, isoWeekday].sort((a, b) => a - b),
    );
    markDirty("settings");
    clearSettingsError("windowDays");
    clearSettingsError("form");
  }

  function handleWindowStartChange(value: string) {
    setWindowStart(value);
    markDirty("settings");
    clearSettingsError("windowStart");
    clearSettingsError("form");
  }

  function handleWindowEndChange(value: string) {
    setWindowEnd(value);
    markDirty("settings");
    clearSettingsError("windowEnd");
    clearSettingsError("form");
  }

  function handleTimezoneChange(value: string) {
    setTimezone(value);
    markDirty("settings");
    clearSettingsError("timezone");
    clearSettingsError("form");
  }

  function handleIncludeOptoutChange(value: boolean) {
    setIncludeOptout(value);
    markDirty("settings");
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
    if (stageIndex(next) < stageIndex(stage)) setStage(next);
  }

  async function handleAudienceContinue() {
    const nextErrors: AudienceStageErrors = validateAudienceBasics(
      name,
      category,
    );
    if (listIds.length === 0) {
      nextErrors.audience = "Choose at least one lead list.";
    } else if (selectedLeadIds.size === 0) {
      nextErrors.audience = "Choose at least one lead.";
    }
    setAudienceErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setAudiencePending(true);
    try {
      const body = {
        name: name.trim(),
        category: category.trim(),
        audience_list_ids: listIds,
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
              body: JSON.stringify(body),
            })
          : await fetch(`/api/sequences/${sequenceId}`, {
              method: "PATCH",
              headers: {
                "Content-Type": "application/json",
                Accept: "application/json",
              },
              body: JSON.stringify({
                name: body.name,
                category: body.category,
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

      setDirty((current) => ({ ...current, audience: false }));
      setStage("content");
    } catch {
      setAudienceErrors({ form: GENERIC_ERROR });
    } finally {
      setAudiencePending(false);
    }
  }

  async function handleContentContinue() {
    const result = validateSteps(steps);
    if (!result.ok) {
      setStepErrors(result.errors);
      return;
    }

    if (sequenceId === null) {
      setStepErrors(["Save the audience before continuing."]);
      return;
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
        body: JSON.stringify({ steps: result.steps }),
      });

      if (!response.ok) {
        setStepErrors([
          await friendlyApiErrorResponse(response, GENERIC_ERROR),
        ]);
        return;
      }

      setSteps(result.steps);
      setDirty((current) => ({ ...current, content: false }));
      setStage("preview");
    } catch {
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
      category,
      mailbox_id: mailboxId,
      window_days: windowDays,
      window_start: windowStart,
      window_end: windowEnd,
      timezone,
      include_optout: includeOptout,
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
          category: parsed.data.category,
          mailbox_id: parsed.data.mailbox_id,
          window_days: parsed.data.window_days,
          window_start: parsed.data.window_start,
          window_end: parsed.data.window_end,
          timezone: parsed.data.timezone,
          include_optout: parsed.data.include_optout,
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

      setDirty((current) => ({
        ...current,
        settings: false,
        audience: false,
      }));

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

      router.push(`/sequences/${sequenceId}`);
      router.refresh();
    } catch {
      setSettingsErrors({ form: GENERIC_ERROR });
    } finally {
      setLaunchPending(false);
    }
  }

  const busy = audiencePending || contentPending || launchPending;
  const showUnsaved =
    stage === "audience" || stage === "content" || stage === "settings"
      ? dirty[stage]
      : false;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 pb-3">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href="/sequences"
            aria-label="Back to sequences"
            className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-gray-600 hover:bg-gray-100 hover:text-black"
          >
            <ArrowLeftIcon className="size-4" aria-hidden="true" />
          </Link>
          <div className="min-w-0">
            <h1 className="text-lg font-medium tracking-tight text-black">
              {mode === "create" ? "New sequence" : "Edit sequence"}
            </h1>
            <p className="truncate text-xs text-gray-500">
              {name.trim() === "" ? "Untitled draft" : name.trim()}
              {category.trim() === "" ? "" : ` · ${category.trim()}`}
            </p>
          </div>
        </div>
        <span className="rounded-full border border-gray-300 px-2 py-0.5 text-xs font-medium text-gray-600">
          Draft
        </span>
      </div>

      <StageIndicator stage={stage} onSelect={handleStageSelect} />

      {stage === "audience" ? (
        <AudienceStage
          name={name}
          category={category}
          onNameChange={handleNameChange}
          onCategoryChange={handleCategoryChange}
          errors={audienceErrors}
          listTree={listTree}
          listIds={listIds}
          onToggleList={handleToggleList}
          classification={classification}
          classificationLoading={classificationLoading}
          classificationError={classificationError}
          onRetryClassification={() =>
            setClassificationNonce((value) => value + 1)
          }
          selectedLeadIds={selectedLeadIds}
          onToggleLead={handleToggleLead}
          onSetGroupSelection={handleSetGroupSelection}
        />
      ) : null}

      {stage === "content" ? (
        <ContentStage
          steps={steps}
          templates={templates}
          errors={stepErrors}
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
          includeOptout={includeOptout}
          onIncludeOptoutChange={handleIncludeOptoutChange}
          audienceCount={selectedLeadIds.size}
          stepCount={steps.length}
          errors={settingsErrors}
          locked={locked}
          sequenceId={sequenceId}
          onLaunch={handleLaunch}
          launchPending={launchPending}
        />
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-200 pt-4">
        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={goToPreviousStage}
            disabled={busy}
          >
            {stage === "audience" ? "Cancel" : "Back"}
          </Button>
          {showUnsaved ? (
            <span className="text-xs text-gray-500">Unsaved changes</span>
          ) : null}
        </div>

        {stage === "audience" ? (
          <Button
            type="button"
            variant="brand"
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
            onClick={handleContentContinue}
            disabled={contentPending}
          >
            {contentPending ? "Saving…" : "Continue"}
          </Button>
        ) : null}

        {stage === "preview" ? (
          <Button
            type="button"
            variant="brand"
            onClick={() => setStage("settings")}
          >
            Continue
          </Button>
        ) : null}
      </div>
    </div>
  );
}
