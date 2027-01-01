"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2Icon } from "lucide-react";

import { TemplateComposer } from "@/components/templates/template-composer";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  noteOverrideSave,
  trackOverrideSave,
} from "@/lib/sequences/override-saves";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import {
  overrideBodyForSave,
  overrideSubjectForSave,
} from "@/lib/sequences/overrides";
import { OVERRIDE_SUBJECT_MAX } from "@/lib/sequences/schema";
import type {
  PreviewEmail,
  PreviewStep,
  SequencePreview,
} from "@/lib/sequences/types";
import type { UnresolvedAttribute } from "@/lib/templates/types";

import { readJson, readSequencePreview, stepLabel } from "./wizard-utils";

const GENERIC_ERROR = "Something went wrong. Try again.";

/** How long typing must pause before a per-recipient edit is saved. */
const AUTOSAVE_DELAY_MS = 700;

const UNRESOLVED_REASON_LABEL: Record<string, string> = {
  missing_value: "Missing value",
  unknown_attribute: "Unknown attribute",
};

type PreviewLoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; preview: SequencePreview };

interface PreviewStageProps {
  sequenceId: string;
  /** Stable array of selected lead ids; the parent memoizes it. */
  leadIds: readonly string[];
}

interface PreviewLead {
  id: string;
  fullName: string;
  email: string;
}

function leadKey(leadId: string, position: number): string {
  return `${leadId}:${position}`;
}

/** First word of a name, used to label a per-recipient edit badge. */
function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? "";
}

/** Stage 3: per-lead, per-step emails, edited directly in the preview. */
export function PreviewStage({ sequenceId, leadIds }: PreviewStageProps) {
  const [state, setState] = useState<PreviewLoadState>({ status: "loading" });
  const [nonce, setNonce] = useState(0);
  const [activeLeadId, setActiveLeadId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const response = await fetch(`/api/sequences/${sequenceId}/preview`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({ lead_ids: leadIds }),
        });

        if (cancelled) return;

        if (!response.ok) {
          setState({
            status: "error",
            message: await friendlyApiErrorResponse(response, GENERIC_ERROR),
          });
          return;
        }

        const preview = readSequencePreview(await readJson(response));
        if (preview === null) {
          setState({ status: "error", message: GENERIC_ERROR });
          return;
        }

        setState({ status: "ready", preview });
      } catch {
        if (!cancelled) {
          setState({ status: "error", message: GENERIC_ERROR });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [sequenceId, leadIds, nonce]);

  const preview = state.status === "ready" ? state.preview : null;

  const leads = useMemo<PreviewLead[]>(() => {
    if (preview === null) return [];
    const seen = new Set<string>();
    const result: PreviewLead[] = [];
    for (const email of preview.emails) {
      if (seen.has(email.lead_id)) continue;
      seen.add(email.lead_id);
      result.push({
        id: email.lead_id,
        fullName: email.lead_full_name,
        email: email.lead_email,
      });
    }
    return result;
  }, [preview]);

  const emailByKey = useMemo(() => {
    const map = new Map<string, PreviewEmail>();
    if (preview === null) return map;
    for (const email of preview.emails) {
      map.set(leadKey(email.lead_id, email.step_position), email);
    }
    return map;
  }, [preview]);

  const steps = useMemo<PreviewStep[]>(() => {
    if (preview === null) return [];
    return [...preview.steps].sort((a, b) => a.position - b.position);
  }, [preview]);

  const activeLead =
    leads.find((lead) => lead.id === activeLeadId) ?? leads[0] ?? null;

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-sm font-medium text-foreground">Preview</h2>

      {state.status === "loading" ? (
        <div
          role="status"
          className="flex items-center gap-2 py-6 text-sm text-muted-foreground"
        >
          <Loader2Icon aria-hidden="true" className="size-4 animate-spin" />
          Rendering previews…
        </div>
      ) : null}

      {state.status === "error" ? (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 text-sm text-destructive"
        >
          <span>{state.message}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setState({ status: "loading" });
              setNonce((value) => value + 1);
            }}
          >
            Retry
          </Button>
        </div>
      ) : null}

      {preview !== null ? (
        <>
          {preview.truncated ? (
            <div
              role="status"
              className="rounded-md border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-sm text-amber-300"
            >
              Preview truncated to keep the page fast.{" "}
              {preview.truncation.leads
                ? "Not every selected lead is shown. "
                : ""}
              {preview.truncation.steps
                ? "Not every step is shown. "
                : ""}
              {preview.truncation.renders
                ? "Some lead/step combinations were not rendered."
                : ""}
            </div>
          ) : null}

          {leads.length === 0 ? (
            <p className="py-6 text-sm text-muted-foreground">
              No previews were rendered.
            </p>
          ) : (
            <>
              <div
                role="group"
                aria-label="Preview lead"
                className="flex gap-1 overflow-x-auto pb-1"
              >
                {leads.map((lead) => {
                  const isActive = activeLead?.id === lead.id;
                  return (
                    <button
                      key={lead.id}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => setActiveLeadId(lead.id)}
                      className={
                        isActive
                          ? "w-48 shrink-0 rounded-sm border border-brand px-3 py-1.5 text-left text-sm text-foreground"
                          : "w-48 shrink-0 rounded-sm border border-border bg-card px-3 py-1.5 text-left text-sm text-muted-foreground hover:text-foreground"
                      }
                    >
                      <span className="block max-w-48 truncate font-medium">
                        {lead.fullName}
                      </span>
                      <span className="block max-w-48 truncate text-xs text-muted-foreground">
                        {lead.email}
                      </span>
                    </button>
                  );
                })}
              </div>

              {activeLead !== null ? (
                <div className="flex flex-col gap-4">
                  {steps.length === 0 ? (
                    <p className="py-6 text-sm text-muted-foreground">
                      No steps saved yet.
                    </p>
                  ) : (
                    steps.map((step) => (
                      <PreviewCard
                        // Key by lead + step: switching the recipient tab
                        // remounts the card so an in-progress edit (and its
                        // draft) cannot be saved against another lead.
                        key={`${activeLead.id}:${step.position}`}
                        sequenceId={sequenceId}
                        step={step}
                        lead={activeLead}
                        email={emailByKey.get(
                          leadKey(activeLead.id, step.position),
                        )}
                        onChanged={() => setNonce((value) => value + 1)}
                      />
                    ))
                  )}
                </div>
              ) : null}
            </>
          )}
        </>
      ) : null}
    </div>
  );
}

function UnresolvedBadges({
  unresolved,
}: {
  unresolved: readonly UnresolvedAttribute[];
}) {
  if (unresolved.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-1.5">
      {unresolved.map((attribute) => (
        <Badge
          key={`${attribute.field}-${attribute.attribute}-${attribute.reason}`}
          variant="outline"
          className="bg-amber-200 text-black"
          title={`${attribute.field} attribute ${attribute.token}`}
        >
          <span className="font-medium">{attribute.attribute}</span>
          <span className="text-black">{attribute.token}</span>
          <span>
            {UNRESOLVED_REASON_LABEL[attribute.reason] ?? attribute.reason}
          </span>
          <span className="tabular-nums">×{attribute.count}</span>
        </Badge>
      ))}
    </div>
  );
}

/** What the drafts should adopt once the next refetched preview arrives. */
/** The typed pair a save sent, used to adopt its refetched render. */
type PendingSync = { subject: string; body: string };

function PreviewCard({
  sequenceId,
  step,
  lead,
  email,
  onChanged,
}: {
  sequenceId: string;
  step: PreviewStep;
  lead: PreviewLead;
  email: PreviewEmail | undefined;
  onChanged: () => void;
}) {
  const [draftSubject, setDraftSubject] = useState(email?.subject ?? "");
  const [draftBody, setDraftBody] = useState(email?.html ?? "");
  const [pending, setPending] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  /**
   * The refetch after a save replaces the rendered email, which can normalize
   * the subject or resolve attribute values. Adopt the new render only when it
   * matches what was saved; anything typed after the save wins.
   */
  const pendingSync = useRef<PendingSync | null>(null);

  // Autosave plumbing: the debounce timer, the latest draft for an unmount
  // flush, and a single in-flight request so saves land in typed order.
  const latestDraft = useRef({ subject: draftSubject, body: draftBody });
  const emailRef = useRef(email);
  const saveTimer = useRef<number | null>(null);
  /** The draft last sent to the server; null means the render is the truth. */
  const sentDraft = useRef<{ subject: string; body: string } | null>(null);
  const queuedDraft = useRef<{ subject: string; body: string } | null>(null);
  const inFlight = useRef<Promise<void> | null>(null);
  const persistRef = useRef<(subject: string, body: string) => Promise<void>>(
    async () => {},
  );

  // Callbacks that outlive a render (the debounce timer, the unmount flush)
  // read the latest committed values through these refs.
  useEffect(() => {
    latestDraft.current = { subject: draftSubject, body: draftBody };
    emailRef.current = email;
  });

  useEffect(() => {
    const sync = pendingSync.current;
    if (sync === null || email === undefined) return;

    if (draftSubject !== sync.subject || draftBody !== sync.body) {
      pendingSync.current = null;
      return;
    }

    pendingSync.current = null;
    sentDraft.current = null;
    setDraftSubject(email.subject);
    setDraftBody(email.html);
  }, [email, draftSubject, draftBody]);

  // Leaving the card (recipient switch, stage change, navigation) must not drop
  // the last keystrokes, so flush a dirty draft once on unmount.
  useEffect(() => {
    return () => {
      // The card is gone, so stop the debounce and save the last keystrokes
      // exactly once.
      if (saveTimer.current !== null) {
        window.clearTimeout(saveTimer.current);
        saveTimer.current = null;
      }
      const current = emailRef.current;
      const latest = latestDraft.current;
      if (current === undefined) return;
      // Against what was last sent, so an edit undone mid-save is saved too.
      const saved = queuedDraft.current ??
        sentDraft.current ?? {
          subject: current.subject,
          body: current.html,
        };
      if (saved.subject === latest.subject && saved.body === latest.body) {
        return;
      }
      trackOverrideSave(persistRef.current(latest.subject, latest.body));
    };
  }, []);

  const label = stepLabel(step.position);
  const daysText =
    step.position === 0
      ? null
      : step.days_after_previous === 0
        ? "Sends with the previous step"
        : `${step.days_after_previous} ${
            step.days_after_previous === 1 ? "day" : "days"
          } after the previous step`;

  const name = firstName(lead.fullName);

  /** Debounces one autosave from the latest typed pair. */
  function scheduleSave(subject: string, body: string) {
    if (saveTimer.current !== null) {
      window.clearTimeout(saveTimer.current);
    }
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = null;
      trackOverrideSave(persistRef.current(subject, body));
    }, AUTOSAVE_DELAY_MS);
  }

  function handleSubjectChange(value: string) {
    setDraftSubject(value);
    if (actionError !== null) setActionError(null);
    scheduleSave(value, draftBody);
  }

  function handleBodyChange(value: string) {
    setDraftBody(value);
    if (actionError !== null) setActionError(null);
    scheduleSave(draftSubject, value);
  }

  /**
   * Saves one per-recipient draft. Saves are serialized: a newer draft waits
   * for the request in flight so the server's last write is the newest typing,
   * never an older payload that happened to arrive later.
   */
  async function persistDraft(subject: string, body: string): Promise<void> {
    const current = emailRef.current;
    if (current === undefined) return;

    if (inFlight.current !== null) {
      queuedDraft.current = { subject, body };
      await inFlight.current;
      return;
    }

    sentDraft.current = { subject, body };
    const saveKey = `${sequenceId}:${lead.id}:${step.position}`;
    const request = (async () => {
      try {
        const response = await fetch(
          `/api/sequences/${sequenceId}/overrides`,
          {
            method: "PUT",
            headers: {
              "Content-Type": "application/json",
              Accept: "application/json",
            },
            body: JSON.stringify({
              step_position: step.position,
              lead_id: lead.id,
              // A field still equal to the step's own render stays inherited,
              // so editing one field never freezes the other; an inherited
              // subject on a subjectless follow-up keeps the reply threaded.
              subject: overrideSubjectForSave({
                baseSubject: current.base_subject,
                draftSubject: subject,
              }),
              body: overrideBodyForSave({
                baseHtml: current.base_html,
                draftBody: body,
              }),
            }),
          },
        );

        noteOverrideSave(saveKey, response.ok);
        if (!response.ok) {
          sentDraft.current = null;
          setActionError(
            await friendlyApiErrorResponse(response, GENERIC_ERROR),
          );
          return;
        }

        pendingSync.current = { subject, body };
        onChanged();
      } catch {
        noteOverrideSave(saveKey, false);
        sentDraft.current = null;
        setActionError(GENERIC_ERROR);
      }
    })();

    inFlight.current = request;
    setPending(true);
    try {
      await request;
    } finally {
      inFlight.current = null;
      setPending(false);
      const queued = queuedDraft.current;
      queuedDraft.current = null;
      if (queued !== null) {
        await persistDraft(queued.subject, queued.body);
      }
    }
  }

  useEffect(() => {
    persistRef.current = persistDraft;
  });

  return (
    <section
      aria-label={`${label} preview for ${lead.fullName}`}
      className="overflow-hidden rounded-lg border border-border bg-card"
    >
      <header className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2.5">
        <h3 className="text-sm font-medium text-foreground">{label}</h3>
        {step.template_name !== null ? (
          <span className="text-xs text-muted-foreground">
            Template: {step.template_name}
          </span>
        ) : null}
        {step.custom ? (
          <Badge variant="secondary" className="text-xs text-foreground">
            {step.template_name !== null ? "Edited" : "Custom"}
          </Badge>
        ) : null}
        {email?.overridden === true ? (
          <Badge
            variant="outline"
            className="bg-brand-soft text-xs text-black"
          >
            {name === "" ? "Edited for recipient" : `Edited for ${name}`}
          </Badge>
        ) : null}
        {daysText !== null ? (
          <span className="ml-auto text-xs text-muted-foreground">{daysText}</span>
        ) : null}
      </header>

      <div className="space-y-2 p-4">
        {email === undefined ? (
          <p className="text-sm text-muted-foreground">
            Not rendered (preview cap reached).
          </p>
        ) : email.error !== null ? (
          <div
            role="alert"
            className="text-sm text-destructive"
          >
            This step could not be rendered: {email.error}
          </div>
        ) : (
          <>
            <UnresolvedBadges unresolved={email.unresolved} />
            <TemplateComposer
              // Previews are fetched in the browser, never server rendered.
              clientOnly
              subject={draftSubject}
              body={draftBody}
              subjectMaxLength={OVERRIDE_SUBJECT_MAX}
              onSubjectChange={handleSubjectChange}
              onBodyChange={handleBodyChange}
            />
            {actionError !== null ? (
              <div
                role="alert"
                className="text-sm text-destructive"
              >
                {actionError}
              </div>
            ) : null}
            {pending ? (
              <div className="flex flex-wrap items-center justify-end gap-2">
                <span className="text-xs text-muted-foreground">Saving…</span>
              </div>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}
