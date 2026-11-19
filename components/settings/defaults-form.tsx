"use client";

import {
  useId,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";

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
import { COMMON_TIMEZONES } from "@/lib/settings/timezones";

const GENERIC_ERROR = "Something went wrong. Try again.";
const CUSTOM_ZONE = "__custom__";

const WEEKDAYS = [
  { iso: 1, short: "Mon" },
  { iso: 2, short: "Tue" },
  { iso: 3, short: "Wed" },
  { iso: 4, short: "Thu" },
  { iso: 5, short: "Fri" },
  { iso: 6, short: "Sat" },
  { iso: 7, short: "Sun" },
] as const;

/** Postgres `time` ("09:00:00") into the value an `<input type="time">` wants. */
function toTimeInput(value: string): string {
  const trimmed = value.trim();
  return /^\d{2}:\d{2}/.test(trimmed) ? trimmed.slice(0, 5) : trimmed;
}

/** Client-safe mirror of the settings row. */
export interface DefaultsSettings {
  default_daily_cap: number;
  timezone: string;
  min_gap_seconds: number;
  max_gap_seconds: number;
  default_window_days: number[];
  default_window_start: string;
  default_window_end: string;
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

/** One plain-language line under a setting name, above its control. */
function FieldDescription({ children }: { children: ReactNode }) {
  return <p className="text-xs text-gray-500">{children}</p>;
}

/** Defaults form: timezone, send window, daily cap, and min/max gap. */
export function DefaultsForm({ settings }: DefaultsFormProps) {
  const router = useRouter();

  const timezoneId = useId();
  const customTimezoneId = useId();
  const windowStartId = useId();
  const windowEndId = useId();
  const capId = useId();
  const minGapId = useId();
  const maxGapId = useId();

  const zoneOptions = useMemo(() => {
    if ((COMMON_TIMEZONES as readonly string[]).includes(settings.timezone)) {
      return [...COMMON_TIMEZONES];
    }
    // Keep the stored zone selectable even when it is outside the short list.
    return [...COMMON_TIMEZONES, settings.timezone];
  }, [settings.timezone]);

  const timezoneIsKnown = (COMMON_TIMEZONES as readonly string[]).includes(
    settings.timezone,
  );

  const [timezoneChoice, setTimezoneChoice] = useState<string>(
    timezoneIsKnown ? settings.timezone : CUSTOM_ZONE,
  );
  const [customTimezone, setCustomTimezone] = useState(
    timezoneIsKnown ? "" : settings.timezone,
  );
  const [windowDays, setWindowDays] = useState<number[]>(
    settings.default_window_days,
  );
  const [windowStart, setWindowStart] = useState(() =>
    toTimeInput(settings.default_window_start),
  );
  const [windowEnd, setWindowEnd] = useState(() =>
    toTimeInput(settings.default_window_end),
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

  function toggleWindowDay(iso: number) {
    setWindowDays((current) =>
      current.includes(iso)
        ? current.filter((day) => day !== iso)
        : [...current, iso].sort((left, right) => left - right),
    );
    clearErrors("default_window_days");
  }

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
      default_window_days: [...windowDays].sort(
        (left, right) => left - right,
      ),
      default_window_start: windowStart,
      default_window_end: windowEnd,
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
          <FieldDescription>
            Sets the clock for send windows and the daily cap.
          </FieldDescription>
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
        </div>
      </section>

      <section className="rounded-lg border border-gray-200 bg-white p-5">
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Days</Label>
            <FieldDescription>
              Days a new sequence sends on by default.
            </FieldDescription>
            <div className="flex flex-wrap gap-3 pt-1">
              {WEEKDAYS.map((day) => (
                <label
                  key={day.iso}
                  htmlFor={`default-day-${day.iso}`}
                  className="flex cursor-pointer items-center gap-2 text-sm text-gray-700"
                >
                  <Checkbox
                    id={`default-day-${day.iso}`}
                    checked={windowDays.includes(day.iso)}
                    disabled={pending}
                    onCheckedChange={() => toggleWindowDay(day.iso)}
                  />
                  {day.short}
                </label>
              ))}
            </div>
            <FieldError message={fieldErrors.default_window_days} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={windowStartId}>Start time</Label>
              <FieldDescription>
                When the default send window opens.
              </FieldDescription>
              <Input
                id={windowStartId}
                type="time"
                value={windowStart}
                onChange={(event) => {
                  setWindowStart(event.target.value);
                  clearErrors("default_window_start");
                }}
                className="w-36"
                disabled={pending}
                aria-invalid={fieldErrors.default_window_start !== undefined}
              />
              <FieldError message={fieldErrors.default_window_start} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={windowEndId}>End time</Label>
              <FieldDescription>
                When it closes. Must be after the start.
              </FieldDescription>
              <Input
                id={windowEndId}
                type="time"
                value={windowEnd}
                onChange={(event) => {
                  setWindowEnd(event.target.value);
                  clearErrors("default_window_end");
                }}
                className="w-36"
                disabled={pending}
                aria-invalid={fieldErrors.default_window_end !== undefined}
              />
              <FieldError message={fieldErrors.default_window_end} />
            </div>
          </div>
        </div>
      </section>

      <section className="rounded-lg border border-gray-200 bg-white p-5">
        <div className="space-y-1.5">
          <Label htmlFor={capId}>Default daily cap</Label>
          <FieldDescription>
            New mailboxes start with this many sends per day.
          </FieldDescription>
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
        </div>
      </section>

      <section className="rounded-lg border border-gray-200 bg-white p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor={minGapId}>Minimum gap (seconds)</Label>
            <FieldDescription>
              Shortest wait between two sends from one mailbox.
            </FieldDescription>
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
            <FieldDescription>
              Longest wait; each send waits a random time in the range.
            </FieldDescription>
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
      </section>
    </form>
  );
}
