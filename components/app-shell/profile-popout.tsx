"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { CameraIcon } from "lucide-react";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

/** Time to move the pointer from the circle into the pop-out. */
const CLOSE_DELAY_MS = 200;

export const POPOUT_ITEM =
  "flex w-full items-center gap-2 px-2 py-1.5 text-left text-sm text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

/**
 * The person's circle at the bottom of the nav. Hovering it (or clicking, for
 * touch and keyboard) opens a pop-out to its right, headed by their name.
 */
export function ProfilePopout({
  name,
  avatar,
  expanded,
  usage,
  onAvatarClick,
  notice = null,
  children,
}: {
  name: string;
  /** The inside of the circle: an initial, or a photo over initials. */
  avatar: ReactNode;
  expanded: boolean;
  /** Sits directly beneath the name, above the divider. */
  usage?: ReactNode;
  /** A mouse click on the circle does this, under a camera shown on hover. */
  onAvatarClick?: () => void;
  /** An error to show under the name; a new one opens the pop-out. */
  notice?: string | null;
  /** The pop-out's items. */
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  // A hover must not move focus; a click or key press should.
  const hovered = useRef(false);
  // Empty for a key press, so only a real mouse click reaches the photo.
  const pointer = useRef("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const [seenNotice, setSeenNotice] = useState(notice);
  if (seenNotice !== notice) {
    setSeenNotice(notice);
    if (notice !== null) setOpen(true);
  }

  function enter(pointerType: string) {
    if (pointerType !== "mouse") return;
    clearTimeout(timer.current);
    if (!open) hovered.current = true;
    setOpen(true);
  }

  function leave(pointerType: string) {
    if (pointerType !== "mouse") return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(false), CLOSE_DELAY_MS);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={name}
          onPointerEnter={(event) => enter(event.pointerType)}
          onPointerLeave={(event) => leave(event.pointerType)}
          onPointerDown={(event) => {
            pointer.current = event.pointerType;
          }}
          title={onAvatarClick ? "Change photo" : undefined}
          onClick={(event) => {
            // A click on an already hovered circle must not close it.
            event.preventDefault();
            clearTimeout(timer.current);
            hovered.current = false;
            setOpen(true);
            if (pointer.current === "mouse") onAvatarClick?.();
            pointer.current = "";
          }}
          className={`group mx-2 flex h-10 min-w-0 items-center rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${
            expanded ? "gap-3 px-2" : "flex-1 justify-center"
          }`}
        >
          <span
            aria-hidden="true"
            className="relative flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-secondary text-sm font-medium text-secondary-foreground"
          >
            {avatar}
            {onAvatarClick ? (
              <span className="absolute inset-0 flex items-center justify-center bg-black/60 text-white opacity-0 transition-opacity group-hover:opacity-100">
                <CameraIcon className="size-4" />
              </span>
            ) : null}
          </span>
          {expanded ? <span className="truncate text-sm">{name}</span> : null}
        </button>
      </PopoverTrigger>

      <PopoverContent
        side="right"
        align="end"
        // On the rail, the pop-out covers the sub-nav column exactly: 9px and
        // -8px are the circle's distance from the rail's edge and the screen's
        // bottom. The mobile drawer has no column beside it.
        sideOffset={expanded ? 12 : 9}
        alignOffset={expanded ? 0 : -8}
        // Leaves the way it came: the base popover only slides on the way in.
        className={`data-[state=closed]:slide-out-to-left-2 ${
          expanded
            ? "w-48 p-1"
            : "w-[12.75rem] rounded-none border-0 border-t border-r p-1.5 shadow-none"
        }`}
        onPointerEnter={(event) => enter(event.pointerType)}
        onPointerLeave={(event) => leave(event.pointerType)}
        onOpenAutoFocus={(event) => {
          if (hovered.current) event.preventDefault();
        }}
        onCloseAutoFocus={(event) => {
          if (hovered.current) event.preventDefault();
        }}
      >
        <div className="border-b border-border">
          <p className="truncate px-2 pt-2 pb-1 text-sm font-medium">{name}</p>
          {usage}
          {notice === null ? null : (
            <p role="alert" className="px-2 pb-2 text-xs text-destructive">
              {notice}
            </p>
          )}
        </div>
        <div
          className="space-y-0.5 pt-1"
          // A link stays in the app, so the pop-out must not stay over the page.
          onClick={(event) => {
            if ((event.target as Element).closest("a")) setOpen(false);
          }}
        >
          {children}
        </div>
      </PopoverContent>
    </Popover>
  );
}
