"use client";

import { useId, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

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
  friendlyApiErrorPayload,
} from "@/lib/api/error-copy";
import {
  SETTINGS_CAP_MAX,
  SETTINGS_CAP_MIN,
  SETTINGS_GAP_MAX_SECONDS,
  SETTINGS_GAP_MIN_SECONDS,
  settingsUpdateSchema,
} from "@/lib/settings/schema";

const GENERIC_ERROR = "Something went wrong. Try again.";
const CUSTOM_ZONE = "__custom__";

/** A short, common IANA list. America/New_York stays first. */
const COMMON_ZONES = [
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Anchorage",
  "Pacific/Honolulu",
  "Europe/London",
  "Europe/Paris",
  "Europe/Berlin",
  "Asia/Tokyo",
  "Asia/Singapore",
  "Australia/Sydney",
  "UTC",
] as const;

/** Client-safe mirror of the settings row. */
export interface DefaultsSettings {
  default_daily_cap: number;
  timezone: string;
  min_gap_seconds: number;
  max_gap_seconds: number;
}

interface DefaultsFormProps {
  settings: DefaultsSettings;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readFieldErrors(payload: unknown): Record<string, string> {
  if (!isRecord(payload) || !isRecord(payload.field_errors)) return {};

  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(payload.field_errors)) {
    if (typeof value === "string" && value !== "") result[key] = value;
  }
  return result;
}

function parseNumberField(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const numeric = Number(trimmed);
  return Number.isFinite(numeric) ? numeric : null;
}

function FieldError({ message }: { message?: string }) {
  if (message === undefined) return null;
  return <p className="text-xs text-destructive">{message}</p>;
}

/** Defaults form: timezone, default daily cap, and min/max send gap. */
export function DefaultsForm({ settings }: DefaultsFormProps) {
  const router = useRouter();

  const timezoneId = useId();
  const customTimezoneId = useId();
  const capId = useId();
  const minGapId = useId();
  const maxGapId = useId();

  const zoneOptions = useMemo(() => {
    if ((COMMON_ZONES as readonly string[]).includes(settings.timezone)) {
      return [...COMMON_ZONES];
    }
    // Keep the stored zone selectable even when it is outside the short list.
    return [...COMMON_ZONES, settings.timezone];
  }, [settings.timezone]);

  const timezoneIsKnown = (COMMON_ZONES as readonly string[]).includes(
    settings.timezone,
  );

  const [timezoneChoice, setTimezoneChoice] = useState<string>(
    timezoneIsKnown ? settings.timezone : CUSTOM_ZONE,
  );
  const [customTimezone, setCustomTimezone] = useState(
    timezoneIsKnown ? "" : settings.timezone,
  );
  const [cap, setCap] = useState(String(settings.default_daily_cap));
  const [minGap, setMinGap] = useState(String(settings.min_gap_seconds));
  const [maxGap, setMaxGap] = useState(String(settings.max_gap_seconds));
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);

  const timezone =
    timezoneChoice === CUSTOM_ZONE ? customTimezone.trim() : timezoneChoice;

  function clearErrors(field?: string) {
    setSaved(false);
    setFormError(null);
    if (field === undefined) {
      setFieldErrors({});
      return;
    }
    setFieldErrors((current) => {
      if (!(field in current)) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setSaved(false);

    const capNumber = parseNumberField(cap);
    const minGapNumber = parseNumberField(minGap);
    const maxGapNumber = parseNumberField(maxGap);

    const numberErrors: Record<string, string> = {};
    if (capNumber === null) numberErrors.default_daily_cap = "Enter a number.";
    if (minGapNumber === null) numberErrors.min_gap_seconds = "Enter a number.";
    if (maxGapNumber === null) numberErrors.max_gap_seconds = "Enter a number.";

    if (Object.keys(numberErrors).length > 0) {
      setFieldErrors(numberErrors);
      return;
    }

    const parsed = settingsUpdateSchema.safeParse({
      default_daily_cap: capNumber,
      timezone,
      min_gap_seconds: minGapNumber,
      max_gap_seconds: maxGapNumber,
    });

    if (!parsed.success) {
      const flattened = parsed.error.flatten();
      const next: Record<string, string> = {};
      for (const [key, messages] of Object.entries(flattened.fieldErrors)) {
        if (Array.isArray(messages) && messages.length > 0) {
          next[key] = messages[0];
        }
      }
      setFieldErrors(next);
      return;
    }

    setFieldErrors({});
    setPending(true);

    try {
      const response = await fetch("/api/settings", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(parsed.data),
      });

      if (!response.ok) {
        let payload: unknown = null;
        try {
          payload = await response.json();
        } catch {
          payload = null;
        }

        const serverFieldErrors = readFieldErrors(payload);
        if (Object.keys(serverFieldErrors).length > 0) {
          setFieldErrors(serverFieldErrors);
        } else {
          setFormError(friendlyApiErrorPayload(payload, GENERIC_ERROR));
        }
        return;
      }

      setSaved(true);
      router.refresh();
    } catch {
      setFormError(GENERIC_ERROR);
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      id="settings-defaults-form"
      onSubmit={handleSubmit}
      className="flex flex-col gap-5"
      noValidate
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-gray-200 pb-3">
        <h1 className="text-lg font-medium tracking-tight text-black">Defaults</h1>
        <div className="ml-auto flex items-center gap-3">
          {saved ? (
            <span role="status" className="text-sm text-emerald-700">
              Saved.
            </span>
          ) : null}
          <Button
            type="submit"
            variant="brand"
            className="shrink-0"
            disabled={pending}
          >
            {pending ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>

      {formError !== null ? (
        <div
          role="alert"
          className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          {formError}
        </div>
      ) : null}

      <section className="rounded-lg border border-gray-200 bg-white p-5">
        <div className="space-y-1.5">
          <Label htmlFor={timezoneId}>Timezone</Label>
          <Select
            value={timezoneChoice}
            onValueChange={(next) => {
              setTimezoneChoice(next);
              clearErrors("timezone");
            }}
            disabled={pending}
          >
            <SelectTrigger id={timezoneId} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {zoneOptions.map((zone) => (
                <SelectItem key={zone} value={zone}>
                  {zone}
                </SelectItem>
              ))}
              <SelectItem value={CUSTOM_ZONE}>Other — type a zone</SelectItem>
            </SelectContent>
          </Select>
          {timezoneChoice === CUSTOM_ZONE ? (
            <div className="mt-2 space-y-1.5">
              <Label htmlFor={customTimezoneId} className="text-xs text-gray-600">
                IANA timezone
              </Label>
              <Input
                id={customTimezoneId}
                value={customTimezone}
                onChange={(event) => {
                  setCustomTimezone(event.target.value);
                  clearErrors("timezone");
                }}
                placeholder="America/New_York"
                autoComplete="off"
                spellCheck={false}
                disabled={pending}
                aria-invalid={fieldErrors.timezone !== undefined}
              />
            </div>
          ) : null}
          <FieldError message={fieldErrors.timezone} />
          <p className="text-xs text-gray-500">
            Sending windows and daily caps are evaluated in this timezone.
          </p>
        </div>
      </section>

      <section className="rounded-lg border border-gray-200 bg-white p-5">
        <div className="space-y-1.5">
          <Label htmlFor={capId}>Default daily cap</Label>
          <Input
            id={capId}
            type="number"
            inputMode="numeric"
            min={SETTINGS_CAP_MIN}
            max={SETTINGS_CAP_MAX}
            value={cap}
            onChange={(event) => {
              setCap(event.target.value);
              clearErrors("default_daily_cap");
            }}
            className="max-w-40 tabular-nums"
            disabled={pending}
            aria-invalid={fieldErrors.default_daily_cap !== undefined}
          />
          <FieldError message={fieldErrors.default_daily_cap} />
          <p className="text-xs text-gray-500">
            Applied to newly connected mailboxes. Existing mailboxes keep their own
            cap.
          </p>
        </div>
      </section>

      <section className="rounded-lg border border-gray-200 bg-white p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor={minGapId}>Minimum gap (seconds)</Label>
            <Input
              id={minGapId}
              type="number"
              inputMode="numeric"
              min={SETTINGS_GAP_MIN_SECONDS}
              max={SETTINGS_GAP_MAX_SECONDS}
              value={minGap}
              onChange={(event) => {
                setMinGap(event.target.value);
                clearErrors("min_gap_seconds");
              }}
              className="tabular-nums"
              disabled={pending}
              aria-invalid={fieldErrors.min_gap_seconds !== undefined}
            />
            <FieldError message={fieldErrors.min_gap_seconds} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={maxGapId}>Maximum gap (seconds)</Label>
            <Input
              id={maxGapId}
              type="number"
              inputMode="numeric"
              min={SETTINGS_GAP_MIN_SECONDS}
              max={SETTINGS_GAP_MAX_SECONDS}
              value={maxGap}
              onChange={(event) => {
                setMaxGap(event.target.value);
                clearErrors("max_gap_seconds");
              }}
              className="tabular-nums"
              disabled={pending}
              aria-invalid={fieldErrors.max_gap_seconds !== undefined}
            />
            <FieldError message={fieldErrors.max_gap_seconds} />
          </div>
        </div>
        <p className="mt-3 text-xs text-gray-500">
          Randomized wait between sends. 2–5 minutes = 120–300 seconds; the
          maximum must be at least the minimum.
        </p>
      </section>
    </form>
  );
}
