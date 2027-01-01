"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type HTMLInputTypeAttribute,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import { tintChip } from "@/components/common/chip-tint";
import { cn } from "@/lib/utils";

/**
 * A bordered card around an icon and a name. Hovering the card itself fills it with the icon's
 * colour, starting at the icon and spreading out to the card's edges. Its dark
 * gray hairline border is always there and does not move.
 */
const CARD =
  "relative isolate z-[1] -my-1.5 inline-flex rounded-lg border-[0.5px] border-border bg-card py-1 pr-3 pl-1.5 text-foreground " +
  "transition-colors duration-200 ease-out " +
  "hover:text-(color:--chip-fg,var(--foreground)) " +
  "group-focus-visible/cell:text-(color:--chip-fg,var(--foreground)) " +
  "hover:duration-267 " +
  "group-focus-visible/cell:duration-267 " +
  "before:absolute before:inset-0 before:-z-10 before:rounded-[7.5px] before:[background:var(--chip-bg,rgb(255_255_255/0.1))] " +
  "before:[clip-path:inset(3px_calc(100%_-_29px)_3px_7px_round_5px)] before:transition-[clip-path] before:duration-200 before:ease-out " +
  "hover:before:[clip-path:inset(0_0_0_0_round_7px)] " +
  "group-focus-visible/cell:before:[clip-path:inset(0_0_0_0_round_7px)] " +
  "hover:before:duration-533 " +
  "group-focus-visible/cell:before:duration-533 " +
  "[&_[data-avatar]]:transition-[border-radius] [&_[data-avatar]]:duration-200 [&_img]:transition-[border-radius] [&_img]:duration-200 " +
  "hover:[&_[data-avatar]]:rounded-none " +
  "group-focus-visible/cell:[&_[data-avatar]]:rounded-none " +
  "hover:[&_[data-avatar]]:duration-533 " +
  "group-focus-visible/cell:[&_[data-avatar]]:duration-533 " +
  "hover:[&_img]:rounded-none " +
  "group-focus-visible/cell:[&_img]:rounded-none " +
  "hover:[&_img]:duration-533 " +
  "group-focus-visible/cell:[&_img]:duration-533 " +
  "motion-reduce:transition-none motion-reduce:before:transition-none";

const DEFAULT_EMPTY_LABEL = "—";
const GENERIC_ERROR = "Could not save. Try again.";

export interface EditableCellProps {
  /** Current, server-backed value for this field ("" means empty). */
  value: string;
  /** Lower-case field name used in the aria labels, e.g. "email". */
  fieldLabel: string;
  /** Human label for the row, e.g. the person's or company's name. */
  rowLabel: string;
  /**
   * PATCHes the single field. Resolves with the canonical value returned by
   * the API, `null` when the field is now empty, or `void` to keep the draft.
   */
  onSave: (value: string) => Promise<string | null | void>;
  /** Client-side validation; returns an error message or null when valid. */
  validate: (value: string) => string | null;
  /** What a typed value will be saved as, shown while the save runs. */
  preview?: (value: string) => string;
  placeholder?: string;
  maxLength?: number;
  emptyLabel?: string;
  inputType?: HTMLInputTypeAttribute;
  /** Shapes typing; by default a value just cannot start with a space. */
  format?: (value: string) => string;
  /** Extra classes for the non-empty display text (e.g. font-medium). */
  displayClassName?: string;
  /**
   * Optional adornment rendered to the left of the display text (e.g. an
   * avatar). It sits inside the same full-cell click target; edit mode does
   * not render it.
   */
  /** A function is given the value on screen, which leads the saved one. */
  leading?: ReactNode | ((shown: string) => ReactNode);
  /** Shows `leading` and the value together as a card. */
  card?: boolean;
  /**
   * Runs on a single click (after a short delay that a double-click cancels).
   * Name cells use it to open the row's edit dialog; other cells omit it.
   */
  onActivate?: () => void;
  /**
   * A transient notice (for example "Not found" from autofill). When it is a
   * non-empty string it is displayed in place of the value while not editing.
   */
  notice?: string | null;
}

/**
 * A table cell that becomes an input on double-click. A single click runs
 * `onActivate` when provided, otherwise it does nothing. Enter or blur closes
 * the editor, shows the new value and saves behind it; a failed save puts the
 * old value back with an error. Escape cancels.
 *
 * The surrounding `<td>` must be positioned (`relative` or sticky): the click
 * target and the editor stretch over it, and the display stays in flow while
 * editing so the column never changes width.
 */
export function EditableCell({
  value,
  fieldLabel,
  rowLabel,
  onSave,
  validate,
  preview,
  placeholder,
  maxLength,
  emptyLabel = DEFAULT_EMPTY_LABEL,
  inputType = "text",
  format,
  displayClassName,
  leading: lead,
  card = false,
  onActivate,
  notice,
}: EditableCellProps) {
  const errorId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  // False once the editor has closed, so a late blur cannot save again.
  const editingRef = useRef(false);
  // Saves run one after another; only the newest one updates the cell.
  const chainRef = useRef<Promise<unknown>>(Promise.resolve());
  const latestSaveRef = useRef(0);
  const pendingRef = useRef(0);
  // What the server last confirmed, to fall back to when a save fails.
  const confirmedRef = useRef(value);
  const clickTimerRef = useRef<number | null>(null);
  // The last value known to be current, so server refreshes sync the cell but
  // the optimistic value set during a save is never clobbered by the stale prop.
  const knownValueRef = useRef(value);
  // What the editor opened with, to tell an untouched draft from an edit.
  const openedWithRef = useRef(value);

  const [displayValue, setDisplayValue] = useState(value);
  const [draft, setDraft] = useState(value);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (value === knownValueRef.current) return;
    knownValueRef.current = value;
    // A save in flight is newer than anything a refresh can bring.
    if (pendingRef.current > 0) return;
    setDisplayValue(value);
    setError(null);
  }, [value]);

  // Entering edit mode focuses and selects the current value.
  useEffect(() => {
    if (!editing) return;
    const input = inputRef.current;
    if (input === null) return;
    input.focus();
    input.select();
  }, [editing]);

  // Clear a pending single-click action if the cell unmounts.
  useEffect(
    () => () => {
      if (clickTimerRef.current !== null) {
        window.clearTimeout(clickTimerRef.current);
      }
    },
    [],
  );

  function handleClick() {
    if (onActivate === undefined) return;
    // Wait out the double-click window so opening the row and editing the
    // cell are mutually exclusive.
    if (clickTimerRef.current !== null) return;
    clickTimerRef.current = window.setTimeout(() => {
      clickTimerRef.current = null;
      onActivate();
    }, 220);
  }

  function handleDoubleClick() {
    if (clickTimerRef.current !== null) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }
    startEditing();
  }

  function startEditing() {
    editingRef.current = true;
    openedWithRef.current = displayValue;
    setDraft(displayValue);
    setError(null);
    setEditing(true);
  }

  function closeEditor() {
    editingRef.current = false;
    setError(null);
    setEditing(false);
  }

  async function commit() {
    if (!editingRef.current) return;

    const typed = draft.trim();

    // Nothing changed: close without a request. That includes an untouched
    // draft whose cell received a newer value while the editor was open.
    if (typed === displayValue || draft === openedWithRef.current) {
      closeEditor();
      return;
    }

    const message = validate(draft);
    if (message !== null) {
      setError(message);
      return;
    }

    closeEditor();
    const next = preview === undefined ? typed : preview(typed);
    if (next === displayValue) return;

    if (pendingRef.current === 0) confirmedRef.current = displayValue;
    pendingRef.current += 1;
    latestSaveRef.current += 1;
    const save = latestSaveRef.current;
    // Optimistic: show the new value immediately.
    setDisplayValue(next);

    const request = chainRef.current.then(() => onSave(next));
    chainRef.current = request.catch(() => undefined);

    try {
      const saved = await request;
      const canonical = saved === undefined ? next : (saved ?? "");
      confirmedRef.current = canonical;
      knownValueRef.current = canonical;
      if (save === latestSaveRef.current) setDisplayValue(canonical);
    } catch (caught) {
      if (save !== latestSaveRef.current) return;
      setDisplayValue(confirmedRef.current);
      setError(
        caught instanceof Error && caught.message.trim() !== ""
          ? caught.message
          : GENERIC_ERROR,
      );
    } finally {
      pendingRef.current -= 1;
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      void commit();
    } else if (event.key === "Escape") {
      event.preventDefault();
      closeEditor();
    }
  }

  const leading = typeof lead === "function" ? lead(displayValue) : lead;

  return (
    <div data-edit-cell className="-mx-3 -my-2.5">
      <button
        type="button"
        onClick={handleClick}
        onFocus={card ? (event) => tintChip(event.currentTarget) : undefined}
        onDoubleClick={handleDoubleClick}
        aria-label={`Edit ${fieldLabel} for ${rowLabel}`}
        className={cn(
          "group/cell block w-full px-3 py-2.5 text-left after:absolute after:inset-0 focus-visible:bg-accent focus-visible:outline-none",
          onActivate === undefined ? "cursor-default" : "cursor-pointer",
          // Kept in flow while editing, to hold the column's width.
          editing && "invisible",
        )}
      >
        <span
          data-chip={card ? "" : undefined}
          onPointerEnter={
            card ? (event) => tintChip(event.currentTarget) : undefined
          }
          className={cn(
            "flex items-center gap-2",
            card && displayValue !== "" && !notice && CARD,
          )}
        >
          {leading !== undefined && leading !== null ? (
            // Negative margins keep the 24px avatar inside the row height
            // the 20px text line already sets.
            <span className="-my-0.5 flex shrink-0 items-center">
              {leading}
            </span>
          ) : null}
          {notice !== undefined && notice !== null && notice !== "" ? (
            <span className="text-muted-foreground">{notice}</span>
          ) : displayValue === "" ? (
            <span className="text-muted-foreground">{emptyLabel}</span>
          ) : (
            <span className={displayClassName}>{displayValue}</span>
          )}
        </span>
      </button>
      {editing ? (
        <input
          ref={inputRef}
          type={inputType}
          value={draft}
          maxLength={maxLength}
          placeholder={placeholder}
          aria-label={`${fieldLabel} for ${rowLabel}`}
          aria-invalid={error !== null}
          aria-describedby={error !== null ? errorId : undefined}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => {
            setDraft(
              (format ?? ((value: string) => value.replace(/^\s+/, "")))(
                event.target.value,
              ),
            );
            if (error !== null) setError(null);
          }}
          onKeyDown={handleKeyDown}
          onBlur={() => {
            void commit();
          }}
          className={cn(
            "absolute right-[5px] left-[5px] z-[2] h-6 w-[calc(100%-10px)] min-w-0 rounded-sm border border-border bg-card px-1.5 text-sm text-foreground outline-none",
            "focus:border-brand",
            // Beside an error the editor moves up to leave the message room.
            error === null ? "top-1/2 -translate-y-1/2" : "top-1.5",
            error !== null && "border-destructive focus:border-destructive",
          )}
        />
      ) : null}
      {error !== null ? (
        <p
          id={errorId}
          role="alert"
          className="px-3 pb-1 text-xs whitespace-nowrap text-destructive"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}
