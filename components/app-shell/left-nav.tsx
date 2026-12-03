"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type FocusEvent } from "react";
import { NAV_ICONS } from "./icons";
import { useInboxUnread } from "./inbox-unread";
import { Logo } from "./logo";
import {
  MAIN_NAV_SECTIONS,
  PINNED_NAV_SECTIONS,
  sectionKeyFromPathname,
  type NavSection,
} from "./nav-config";

interface LeftNavProps {
  /** "rail" is the fixed desktop nav; "drawer" is the always-expanded mobile nav. */
  variant?: "rail" | "drawer";
  /** Called after a link is activated (used to close the mobile drawer). */
  onNavigate?: () => void;
  className?: string;
}

const LINK_BASE =
  "flex h-10 items-center rounded-md text-base leading-5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1";

const ACTIVE_LINK = "bg-gray-100 text-black";
const INACTIVE_LINK = "text-gray-600 hover:bg-gray-50 hover:text-black";

const LOGO_LINK =
  "flex items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1";

const LABEL =
  "truncate whitespace-nowrap transition-[max-width,opacity] duration-300 ease-in-out";

export function LeftNav({
  variant = "rail",
  onNavigate,
  className = "",
}: LeftNavProps) {
  const pathname = usePathname();
  const { count: unreadCount } = useInboxUnread();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [keyboardMode, setKeyboardMode] = useState(false);

  // Track input modality at the window level: a Tab press that moves focus into
  // the nav happens before focus lands, so an aside-local keydown listener
  // would miss it. A mouse click must not pin the nav open after the pointer
  // leaves.
  useEffect(() => {
    const onKeyDown = () => setKeyboardMode(true);
    const onMouseDown = () => setKeyboardMode(false);

    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("mousedown", onMouseDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("mousedown", onMouseDown, true);
    };
  }, []);

  const isRail = variant === "rail";
  // Hover expands while the pointer is inside; keyboard focus expands even if
  // the pointer has left. A mouse click moves focus but does not pin the nav.
  const expanded = !isRail || hovered || (focused && keyboardMode);
  const activeKey = sectionKeyFromPathname(pathname);

  function handleMouseLeave() {
    setHovered(false);
  }

  function handleBlur(event: FocusEvent<HTMLElement>) {
    const nextFocus = event.relatedTarget as Node | null;
    if (nextFocus && event.currentTarget.contains(nextFocus)) return;
    setFocused(false);
  }

  function renderSection(section: NavSection) {
    const Icon = NAV_ICONS[section.icon];
    const active = section.key === activeKey;
    // Unread replies live under Sequences; the badge stays on the rail icon
    // even when the Inbox sub-nav is not on screen.
    const unread = section.key === "sequences" ? unreadCount : 0;
    return (
      <li key={section.key}>
        <Link
          href={section.href}
          aria-label={
            unread > 0
              ? `${section.label}, ${unread} unread`
              : section.label
          }
          aria-current={active ? "page" : undefined}
          title={expanded ? undefined : section.label}
          onClick={onNavigate}
          className={`${LINK_BASE} mx-2 ${expanded ? "gap-3 px-3" : "justify-center"} ${
            active ? ACTIVE_LINK : INACTIVE_LINK
          }`}
        >
          <span className="relative shrink-0">
            <Icon className="h-5 w-5" />
            {unread > 0 ? (
              <span
                aria-hidden="true"
                className="absolute -right-2 -top-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-semibold leading-none text-white tabular-nums"
              >
                {unread > 99 ? "99+" : unread}
              </span>
            ) : null}
          </span>
          <span
            className={`${LABEL} ${
              expanded ? "max-w-[9rem] opacity-100" : "max-w-0 overflow-hidden opacity-0"
            }`}
          >
            {section.label}
          </span>
        </Link>
      </li>
    );
  }

  const containerClasses = isRail
    ? `fixed inset-y-0 left-0 z-30 hidden flex-col overflow-hidden border-r border-gray-200 bg-white transition-[width] duration-300 ease-in-out md:flex ${
        expanded ? "w-44 shadow-xl" : "w-16"
      } ${className}`
    : `flex h-full w-44 flex-col overflow-hidden bg-white ${className}`;

  return (
    <aside
      aria-label="Primary"
      className={containerClasses}
      onMouseEnter={isRail ? () => setHovered(true) : undefined}
      onMouseLeave={isRail ? handleMouseLeave : undefined}
      onFocusCapture={isRail ? () => setFocused(true) : undefined}
      onBlurCapture={isRail ? handleBlur : undefined}
    >
      <div
        className={`flex h-16 shrink-0 items-center border-b border-gray-200 ${
          expanded ? "gap-3 pl-[18px] pr-4" : "justify-center"
        }`}
      >
        <Link
          href="/leads"
          aria-label="Gatherer — People"
          onClick={onNavigate}
          className={LOGO_LINK}
        >
          <Logo expanded={expanded} priority />
        </Link>
      </div>

      <nav aria-label="Main" className="mt-2 min-h-0 flex-1 overflow-y-auto py-1">
        <ul className="space-y-1">{MAIN_NAV_SECTIONS.map(renderSection)}</ul>
      </nav>

      <div className="mt-auto shrink-0 border-t border-gray-200 py-2">
        <nav aria-label="Settings">
          <ul className="space-y-1">{PINNED_NAV_SECTIONS.map(renderSection)}</ul>
        </nav>
      </div>
    </aside>
  );
}
