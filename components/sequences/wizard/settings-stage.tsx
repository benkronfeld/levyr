"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { RocketIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TimePicker } from "@/components/ui/time-picker";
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
  audienceCount: number;
  stepCount: number;
  errors: SettingsStageErrors;
  locked: boolean;
  sequenceId: string;
  onLaunch: () => void;
  launchPending: boolean;
  /** The launch succeeded: the rocket lifts off. */
  launched: boolean;
  /** The wizard's Back button, shown on the Launch button's line. */
  back: ReactNode;
}

function FieldError({ message }: { message?: string }) {
  if (message === undefined) return null;
  return <p className="text-xs text-destructive">{message}</p>;
}

/** One setting: its name on the left, its control on the right. */
function Row({
  label,
  htmlFor,
  labelId,
  children,
}: {
  label: string;
  htmlFor?: string;
  labelId?: string;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-2 py-6 sm:grid-cols-[11rem_1fr] sm:gap-4">
      <Label id={labelId} htmlFor={htmlFor} className="sm:h-9">
        {label}
      </Label>
      <div className="min-w-0 space-y-1.5">{children}</div>
    </div>
  );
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
  audienceCount,
  stepCount,
  errors,
  locked,
  sequenceId,
  onLaunch,
  launchPending,
  launched,
  back,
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
            This signal has already launched and can no longer be edited.
          </p>
          <p className="mt-1">
            Pause or resume it instead.{" "}
            <Link
              href={`/sequences/${sequenceId}`}
              className="font-medium underline"
            >
              View signal
            </Link>
          </p>
        </div>
      ) : null}

      {errors.form !== undefined ? (
        <div
          role="alert"
          className="text-sm text-destructive"
        >
          {errors.form}
        </div>
      ) : null}

      <div>
        <Row label="Sending mailbox" htmlFor="sequence-mailbox">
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
        </Row>

        <Row label="Timezone" htmlFor="sequence-timezone">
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
              <SelectItem value={CUSTOM_ZONE}>Other — type a zone</SelectItem>
            </SelectContent>
          </Select>
          {timezoneChoice === CUSTOM_ZONE ? (
            <Input
              id="sequence-timezone-custom"
              aria-label="IANA timezone"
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
          ) : null}
          <FieldError message={errors.timezone} />
        </Row>

        <Row label="Send days" labelId="sequence-days">
          <div
            role="group"
            aria-labelledby="sequence-days"
            className="grid min-h-9 grid-cols-4 items-center gap-3 sm:flex sm:flex-wrap sm:justify-start sm:gap-x-[5.5%]"
          >
            {WEEKDAYS.map((day) => (
              <label
                key={day.iso}
                htmlFor={`sequence-day-${day.iso}`}
                className={
                  locked
                    ? "flex cursor-not-allowed items-center gap-2 text-sm text-muted-foreground/80"
                    : "flex cursor-pointer items-center gap-2 text-sm text-foreground/90"
                }
              >
                <Checkbox
                  id={`sequence-day-${day.iso}`}
                  checked={windowDays.includes(day.iso)}
                  disabled={locked}
                  onCheckedChange={() => onToggleWindowDay(day.iso)}
                />
                {day.short}
              </label>
            ))}
          </div>
          <FieldError message={errors.windowDays} />
        </Row>

        <Row label="Send window" htmlFor="sequence-window-start">
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
            <TimePicker
              id="sequence-window-start"
              aria-label="Start time"
              value={windowStart}
              onChange={onWindowStartChange}
              disabled={locked}
              aria-invalid={errors.windowStart !== undefined}
              className="w-full"
            />
            <span className="text-sm text-muted-foreground">to</span>
            <TimePicker
              id="sequence-window-end"
              aria-label="End time"
              value={windowEnd}
              onChange={onWindowEndChange}
              disabled={locked}
              aria-invalid={errors.windowEnd !== undefined}
              className="w-full"
            />
          </div>
          <FieldError message={errors.windowStart} />
          <FieldError message={errors.windowEnd} />
        </Row>
      </div>

      <section
        aria-labelledby="settings-summary-heading"
        className="border-t border-border pt-6 pb-1"
      >
        <h2
          id="settings-summary-heading"
          className="text-sm font-medium text-foreground"
        >
          Summary
        </h2>
        <dl className="mt-5 grid gap-x-6 gap-y-6 text-sm sm:grid-cols-2 [&_dd]:mt-1.5">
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

      <div className="flex flex-wrap items-center justify-between gap-2 pt-4">
        <div className="flex *:min-w-28">{back}</div>
        <Button
          type="button"
          variant="brand"
          onClick={onLaunch}
          disabled={launchPending || launched || locked}
          // The wrapped icon keeps the padding of a button with an icon.
          className={cn("px-3", launched && "disabled:opacity-100")}
        >
          {/* Slightly larger than the icon, to leave room for the rumble. */}
          <span
            aria-hidden="true"
            className="-m-0.5 flex size-5 items-center justify-center overflow-hidden"
          >
            <RocketIcon
              className={cn("size-4", launched && "rocket-liftoff")}
            />
          </span>
          {/* As wide as the longest label, so the rocket never shifts. */}
          <span className="grid justify-items-center *:col-start-1 *:row-start-1">
            <span>
              {launched
                ? "Launched"
                : launchPending
                  ? "Launching…"
                  : "Launch signal"}
            </span>
            <span aria-hidden="true" className="invisible">
              Launch signal
            </span>
          </span>
        </Button>
      </div>
    </div>
  );
}
