"use client";

import { useState } from "react";
import Link from "next/link";
import { RocketIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { MailboxPublic } from "@/lib/gmail/types";
import { COMMON_TIMEZONES, isCommonTimezone } from "@/lib/settings/timezones";

import { WEEKDAYS, formatWindowDays } from "./wizard-utils";

const CUSTOM_ZONE = "__custom__";

export interface SettingsStageErrors {
  mailbox?: string;
  windowDays?: string;
  windowStart?: string;
  windowEnd?: string;
  timezone?: string;
  form?: string;
}

interface SettingsStageProps {
  mailboxes: readonly MailboxPublic[];
  mailboxId: string | null;
  onMailboxChange: (mailboxId: string | null) => void;
  windowDays: readonly number[];
  onToggleWindowDay: (isoWeekday: number) => void;
  windowStart: string;
  onWindowStartChange: (value: string) => void;
  windowEnd: string;
  onWindowEndChange: (value: string) => void;
  timezone: string;
  onTimezoneChange: (value: string) => void;
  includeOptout: boolean;
  onIncludeOptoutChange: (value: boolean) => void;
  audienceCount: number;
  stepCount: number;
  errors: SettingsStageErrors;
  locked: boolean;
  sequenceId: string;
  onLaunch: () => void;
  launchPending: boolean;
}

function FieldError({ message }: { message?: string }) {
  if (message === undefined) return null;
  return <p className="text-xs text-destructive">{message}</p>;
}

/** Stage 4: sending mailbox, weekday window, times, timezone, and Launch. */
export function SettingsStage({
  mailboxes,
  mailboxId,
  onMailboxChange,
  windowDays,
  onToggleWindowDay,
  windowStart,
  onWindowStartChange,
  windowEnd,
  onWindowEndChange,
  timezone,
  onTimezoneChange,
  includeOptout,
  onIncludeOptoutChange,
  audienceCount,
  stepCount,
  errors,
  locked,
  sequenceId,
  onLaunch,
  launchPending,
}: SettingsStageProps) {
  const timezoneIsKnown = isCommonTimezone(timezone);
  const [timezoneChoice, setTimezoneChoice] = useState<string>(
    timezoneIsKnown ? timezone : CUSTOM_ZONE,
  );
  const [customTimezone, setCustomTimezone] = useState(
    timezoneIsKnown ? "" : timezone,
  );

  const activeMailboxes = mailboxes.filter(
    (mailbox) => mailbox.status === "active",
  );

  return (
    <div className="flex flex-col gap-4">
      {locked ? (
        <div
          role="alert"
          className="rounded-md border border-amber-500/40 bg-amber-500/15 px-4 py-3 text-sm text-amber-300"
        >
          <p className="font-medium">
            This sequence has already launched and can no longer be edited.
          </p>
          <p className="mt-1">
            Pause or resume it instead.{" "}
            <Link
              href={`/sequences/${sequenceId}`}
              className="font-medium underline"
            >
              View sequence
            </Link>
          </p>
        </div>
      ) : null}

      {errors.form !== undefined ? (
        <div
          role="alert"
          className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          {errors.form}
        </div>
      ) : null}

      <section
        aria-labelledby="settings-sender-heading"
        className="rounded-lg border border-border bg-card p-5"
      >
        <h2
          id="settings-sender-heading"
          className="text-sm font-medium text-foreground"
        >
          Sender
        </h2>
        <div className="mt-3 max-w-xl space-y-1.5">
          <Label htmlFor="sequence-mailbox">Sending mailbox</Label>
          <Select
            value={mailboxId ?? undefined}
            onValueChange={(value) => onMailboxChange(value)}
            disabled={locked}
          >
            <SelectTrigger
              id="sequence-mailbox"
              className="w-full"
              aria-invalid={errors.mailbox !== undefined}
            >
              <SelectValue placeholder="Choose a mailbox" />
            </SelectTrigger>
            <SelectContent>
              {mailboxes.map((mailbox) => (
                <SelectItem
                  key={mailbox.id}
                  value={mailbox.id}
                  disabled={mailbox.status !== "active"}
                >
                  {mailbox.address}
                  {mailbox.status === "active" ? "" : ` — ${mailbox.status}`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldError message={errors.mailbox} />
          {activeMailboxes.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No active mailboxes. Connect one in{" "}
              <Link href="/settings" className="text-brand underline">
                Settings
              </Link>
              .
            </p>
          ) : null}
        </div>
      </section>

      <section
        aria-labelledby="settings-window-heading"
        className="rounded-lg border border-border bg-card p-5"
      >
        <h2
          id="settings-window-heading"
          className="text-sm font-medium text-foreground"
        >
          Sending window
        </h2>

        <fieldset className="mt-3">
          <legend className="text-sm font-medium text-foreground/90">Days</legend>
          <div className="mt-1.5 flex flex-wrap gap-3">
            {WEEKDAYS.map((day) => {
              const checkboxId = `sequence-day-${day.iso}`;
              return (
                <label
                  key={day.iso}
                  htmlFor={checkboxId}
                  className={
                    locked
                      ? "flex cursor-not-allowed items-center gap-2 text-sm text-muted-foreground/80"
                      : "flex cursor-pointer items-center gap-2 text-sm text-foreground/90"
                  }
                >
                  <Checkbox
                    id={checkboxId}
                    checked={windowDays.includes(day.iso)}
                    disabled={locked}
                    onCheckedChange={() => onToggleWindowDay(day.iso)}
                  />
                  {day.short}
                </label>
              );
            })}
          </div>
          <FieldError message={errors.windowDays} />
        </fieldset>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="sequence-window-start">Start time</Label>
            <Input
              id="sequence-window-start"
              type="time"
              value={windowStart}
              onChange={(event) => onWindowStartChange(event.target.value)}
              disabled={locked}
              aria-invalid={errors.windowStart !== undefined}
              className="w-36"
            />
            <FieldError message={errors.windowStart} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sequence-window-end">End time</Label>
            <Input
              id="sequence-window-end"
              type="time"
              value={windowEnd}
              onChange={(event) => onWindowEndChange(event.target.value)}
              disabled={locked}
              aria-invalid={errors.windowEnd !== undefined}
              className="w-36"
            />
            <FieldError message={errors.windowEnd} />
          </div>
        </div>
      </section>

      <section
        aria-labelledby="settings-timezone-heading"
        className="rounded-lg border border-border bg-card p-5"
      >
        <h2
          id="settings-timezone-heading"
          className="text-sm font-medium text-foreground"
        >
          Timezone
        </h2>
        <div className="mt-3 max-w-xl space-y-1.5">
          <Label htmlFor="sequence-timezone">Timezone</Label>
          <Select
            value={timezoneChoice}
            onValueChange={(value) => {
              setTimezoneChoice(value);
              onTimezoneChange(
                value === CUSTOM_ZONE ? customTimezone.trim() : value,
              );
            }}
            disabled={locked}
          >
            <SelectTrigger
              id="sequence-timezone"
              className="w-full"
              aria-invalid={errors.timezone !== undefined}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {COMMON_TIMEZONES.map((zone) => (
                <SelectItem key={zone} value={zone}>
                  {zone}
                </SelectItem>
              ))}
              <SelectItem value={CUSTOM_ZONE}>
                Other — type a zone
              </SelectItem>
            </SelectContent>
          </Select>

          {timezoneChoice === CUSTOM_ZONE ? (
            <div className="mt-2 space-y-1.5">
              <Label
                htmlFor="sequence-timezone-custom"
                className="text-xs text-muted-foreground"
              >
                IANA timezone
              </Label>
              <Input
                id="sequence-timezone-custom"
                value={customTimezone}
                onChange={(event) => {
                  setCustomTimezone(event.target.value);
                  onTimezoneChange(event.target.value);
                }}
                placeholder="America/New_York"
                autoComplete="off"
                spellCheck={false}
                disabled={locked}
                aria-invalid={errors.timezone !== undefined}
              />
            </div>
          ) : null}
          <FieldError message={errors.timezone} />
        </div>
      </section>

      <section
        aria-labelledby="settings-optout-heading"
        className="rounded-lg border border-border bg-card p-5"
      >
        <h2
          id="settings-optout-heading"
          className="text-sm font-medium text-foreground"
        >
          Opt-out line
        </h2>
        <label
          htmlFor="sequence-optout"
          className={
            locked
              ? "mt-3 flex cursor-not-allowed items-start gap-2.5 text-sm text-muted-foreground/80"
              : "mt-3 flex cursor-pointer items-start gap-2.5 text-sm text-foreground/90"
          }
        >
          <Checkbox
            id="sequence-optout"
            checked={includeOptout}
            disabled={locked}
            onCheckedChange={(value) => onIncludeOptoutChange(value === true)}
            className="mt-0.5"
          />
          Add an unsubscribe link to every email
        </label>
      </section>

      <section
        aria-labelledby="settings-summary-heading"
        className="rounded-lg border border-border bg-muted p-5"
      >
        <h2
          id="settings-summary-heading"
          className="text-sm font-medium text-foreground"
        >
          Summary
        </h2>
        <dl className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
          <div className="flex justify-between gap-3 sm:block">
            <dt className="text-muted-foreground">Audience</dt>
            <dd className="text-foreground tabular-nums">
              {audienceCount} {audienceCount === 1 ? "lead" : "leads"}
            </dd>
          </div>
          <div className="flex justify-between gap-3 sm:block">
            <dt className="text-muted-foreground">Steps</dt>
            <dd className="text-foreground tabular-nums">{stepCount}</dd>
          </div>
          <div className="flex justify-between gap-3 sm:col-span-2 sm:block">
            <dt className="text-muted-foreground">Window</dt>
            <dd className="text-foreground">
              {formatWindowDays(windowDays)}, {windowStart || "—"}–
              {windowEnd || "—"} ({timezone || "no timezone"})
            </dd>
          </div>
        </dl>
      </section>

      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
        <Button
          type="button"
          variant="brand"
          onClick={onLaunch}
          disabled={launchPending || locked}
        >
          <RocketIcon aria-hidden="true" />
          {launchPending ? "Launching…" : "Launch sequence"}
        </Button>
      </div>
    </div>
  );
}
