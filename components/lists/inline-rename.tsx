"use client";

import { useRef, useState } from "react";

/**
 * A folder, list or signal name edited where it stands, like a table cell: Enter or
 * clicking away saves, Escape keeps the old name.
 */
export function InlineRename({
  label,
  name,
  draft,
  onDraft,
  onSave,
  onCancel,
  maxLength = 100,
}: {
  label: string;
  name: string;
  /** Text already typed, when the box is being restored. */
  draft?: string | null;
  onDraft: (value: string) => void;
  onSave: (value: string) => void;
  onCancel: () => void;
  maxLength?: number;
}) {
  const [value, setValue] = useState(draft ?? name);
  // Enter and Escape unmount the input, which must not save a second time.
  const done = useRef(false);

  function finish(save: boolean) {
    if (done.current) return;
    done.current = true;
    if (save) onSave(value);
    else onCancel();
  }

  return (
    <input
      autoFocus
      aria-label={label}
      value={value}
      maxLength={maxLength}
      onChange={(event) => {
        setValue(event.target.value);
        onDraft(event.target.value);
      }}
      onFocus={(event) => {
        // A restored draft keeps the caret at its end.
        if (value === name) event.currentTarget.select();
      }}
      onBlur={() => finish(true)}
      onKeyDown={(event) => {
        if (event.key === "Enter" && !event.nativeEvent.isComposing) {
          finish(true);
        }
        if (event.key === "Escape") finish(false);
      }}
      className="h-5 w-full min-w-0 bg-transparent text-foreground outline-none"
    />
  );
}
