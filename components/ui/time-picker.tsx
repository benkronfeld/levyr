"use client";

import * as React from "react";
import { ClockIcon } from "lucide-react";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";

type Period = "AM" | "PM";

const HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const MINUTES = Array.from({ length: 60 }, (_, minute) => minute);
const PERIODS: Period[] = ["AM", "PM"];

const pad = (value: number) => String(value).padStart(2, "0");

function parse(value: string) {
  const match = /^(\d{2}):(\d{2})/.exec(value);
  if (!match) return null;
  const hour24 = Number(match[1]);
  return {
    hour: hour24 % 12 || 12,
    minute: Number(match[2]),
    period: (hour24 < 12 ? "AM" : "PM") as Period,
  };
}

function toValue(hour: number, minute: number, period: Period) {
  return `${pad((hour % 12) + (period === "PM" ? 12 : 0))}:${pad(minute)}`;
}

function Column<T extends number | string>({
  label,
  options,
  selected,
  format,
  onSelect,
}: {
  label: string;
  options: T[];
  selected: T;
  format: (option: T) => string;
  onSelect: (option: T) => void;
}) {
  const listRef = React.useRef<HTMLDivElement>(null);

  // Open with the current choice in the middle of its column.
  React.useEffect(() => {
    const list = listRef.current;
    const item = list?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!list || !item) return;
    list.scrollTop =
      item.offsetTop - (list.clientHeight - item.offsetHeight) / 2;
  }, []);

  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const step =
      event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const index =
      (options.indexOf(selected) + step + options.length) % options.length;
    onSelect(options[index]);
    listRef.current?.querySelectorAll("button")[index]?.focus();
  }

  return (
    <div
      ref={listRef}
      role="listbox"
      aria-label={label}
      onKeyDown={onKeyDown}
      className="relative flex h-56 w-16 flex-col gap-0.5 overflow-y-auto overscroll-contain p-1.5 [scrollbar-width:none]"
    >
      {options.map((option) => {
        const active = option === selected;
        return (
          <button
            key={option}
            type="button"
            role="option"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onSelect(option)}
            className={cn(
              "h-8 shrink-0 rounded-md text-sm tabular-nums outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/50",
              active
                ? "bg-primary font-medium text-primary-foreground"
                : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
            )}
          >
            {format(option)}
          </button>
        );
      })}
    </div>
  );
}

/** A time of day. `value` and `onChange` use 24-hour `HH:MM`. */
export function TimePicker({
  value,
  onChange,
  className,
  ...props
}: Omit<React.ComponentProps<"button">, "value" | "onChange"> & {
  value: string;
  onChange: (value: string) => void;
}) {
  const time = parse(value);
  const { hour, minute, period } = time ?? {
    hour: 9,
    minute: 0,
    period: "AM" as Period,
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "flex h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-transparent px-3 text-sm tabular-nums shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 data-[state=open]:border-ring",
            className,
          )}
          {...props}
        >
          {time ? `${pad(hour)}:${pad(minute)} ${period}` : "Select time"}
          <ClockIcon className="size-4 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="flex w-auto divide-x divide-border"
        // Start on the selected hour, not the first button.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          (event.currentTarget as HTMLElement)
            .querySelector<HTMLElement>('[aria-selected="true"]')
            ?.focus({ preventScroll: true });
        }}
      >
        <Column
          label="Hour"
          options={HOURS}
          selected={hour}
          format={pad}
          onSelect={(next) => onChange(toValue(next, minute, period))}
        />
        <Column
          label="Minute"
          options={MINUTES}
          selected={minute}
          format={pad}
          onSelect={(next) => onChange(toValue(hour, next, period))}
        />
        <Column
          label="AM or PM"
          options={PERIODS}
          selected={period}
          format={(option) => option}
          onSelect={(next) => onChange(toValue(hour, minute, next))}
        />
      </PopoverContent>
    </Popover>
  );
}
