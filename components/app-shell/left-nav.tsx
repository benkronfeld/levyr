"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId, useState, type FocusEvent } from "react";
import { signOut } from "@/lib/auth/actions";
import { ChevronIcon, LogoutIcon, NAV_ICONS } from "./icons";
import { Logo } from "./logo";
import {
  MAIN_NAV_SECTIONS,
  PINNED_NAV_SECTIONS,
  sectionKeyFromPathname,
  type NavSection,
} from "./nav-config";

type ExpansionMode = "auto" | "open" | "closed";

interface LeftNavProps {
  /** "rail" is the fixed desktop nav; "drawer" is the always-expanded mobile nav. */
  variant?: "rail" | "drawer";
  ownerEmail?: string | null;
  /** Called after a link is activated (used to close the mobile drawer). */
  onNavigate?: () => void;
  className?: string;
}

const LINK_BASE =
  "flex h-10 items-center rounded-md text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1";

const ACTIVE_LINK = "bg-accent/10 text-accent";
const INACTIVE_LINK = "text-gray-600 hover:bg-gray-100 hover:text-black";

const TOGGLE_BUTTON =
  "flex h-9 items-center rounded-md text-xs font-medium text-gray-500 transition-colors hover:bg-gray-100 hover:text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1";

const LOGO_LINK =
  "flex items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1";

export function LeftNav({
  variant = "rail",
  ownerEmail,
  onNavigate,
  className = "",
}: LeftNavProps) {
  const pathname = usePathname();
  const panelId = useId();
  const [mode, setMode] = useState<ExpansionMode>("auto");
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);

  const isRail = variant === "rail";
  const expanded = !isRail || mode === "open" || (mode === "auto" && (hovered || focused));
  const activeKey = sectionKeyFromPathname(pathname);

  function handleMouseLeave() {
    setHovered(false);
    // An explicit collapse lasts until the pointer leaves; hover can peek again.
    if (!focused) {
      setMode((current) => (current === "closed" ? "auto" : current));
    }
  }

  function handleBlur(event: FocusEvent<HTMLElement>) {
    const nextFocus = event.relatedTarget as Node | null;
    if (nextFocus && event.currentTarget.contains(nextFocus)) return;
    setFocused(false);
    setMode((current) => (current === "closed" ? "auto" : current));
  }

  function handleToggle() {
    setMode(expanded ? "closed" : "open");
  }

  function renderSection(section: NavSection) {
    const Icon = NAV_ICONS[section.icon];
    const active = section.key === activeKey;
    return (
      <li key={section.key}>
        <Link
          href={section.href}
          aria-label={section.label}
          aria-current={active ? "page" : undefined}
          title={expanded ? undefined : section.label}
          onClick={onNavigate}
          className={`${LINK_BASE} mx-2 ${expanded ? "gap-3 px-3" : "justify-center"} ${
            active ? ACTIVE_LINK : INACTIVE_LINK
          }`}
        >
          <Icon className="h-5 w-5 shrink-0" />
          {expanded ? <span className="truncate">{section.label}</span> : null}
        </Link>
      </li>
    );
  }

  const containerClasses = isRail
    ? `fixed inset-y-0 left-0 z-30 hidden flex-col overflow-hidden border-r border-gray-200 bg-white transition-[width] duration-150 ease-out md:flex ${
        expanded ? "w-60 shadow-xl" : "w-16"
      } ${className}`
    : `flex h-full w-60 flex-col overflow-hidden bg-white ${className}`;

  return (
    <aside
      id={panelId}
      aria-label="Primary"
      className={containerClasses}
      onMouseEnter={isRail ? () => setHovered(true) : undefined}
      onMouseLeave={isRail ? handleMouseLeave : undefined}
      onFocusCapture={isRail ? () => setFocused(true) : undefined}
      onBlurCapture={isRail ? handleBlur : undefined}
    >
      <div
        className={`flex h-16 shrink-0 items-center border-b border-gray-200 ${
          expanded ? "gap-3 px-4" : "justify-center"
        }`}
      >
        <Link href="/leads" aria-label="Gatherer — People" onClick={onNavigate} className={LOGO_LINK}>
          <Logo expanded={expanded} priority />
        </Link>
      </div>

      {isRail ? (
        <div className="mt-2 px-2">
          <button
            type="button"
            onClick={handleToggle}
            aria-expanded={expanded}
            aria-controls={panelId}
            aria-label={expanded ? "Collapse navigation" : "Expand navigation"}
            title={expanded ? "Collapse navigation" : "Expand navigation"}
            className={`${TOGGLE_BUTTON} w-full ${expanded ? "gap-3 px-3" : "justify-center"}`}
          >
            <ChevronIcon
              className={`h-4 w-4 shrink-0 transition-transform ${
                expanded ? "rotate-180" : ""
              }`}
            />
            {expanded ? <span className="truncate">Collapse</span> : null}
          </button>
        </div>
      ) : null}

      <nav aria-label="Main" className="mt-2 min-h-0 flex-1 overflow-y-auto py-1">
        <ul className="space-y-1">{MAIN_NAV_SECTIONS.map(renderSection)}</ul>
      </nav>

      <div className="mt-auto shrink-0 border-t border-gray-200 py-2">
        <nav aria-label="Settings">
          <ul className="space-y-1">{PINNED_NAV_SECTIONS.map(renderSection)}</ul>
        </nav>

        {expanded && ownerEmail ? (
          <p className="mx-3 mt-2 truncate text-xs text-gray-500" title={ownerEmail}>
            {ownerEmail}
          </p>
        ) : null}

        <form action={signOut} className="mt-1 px-2">
          <button
            type="submit"
            aria-label="Sign out"
            title={expanded ? undefined : "Sign out"}
            className={`${LINK_BASE} w-full ${
              expanded ? "gap-3 px-3" : "justify-center"
            } text-gray-600 hover:bg-gray-100 hover:text-black`}
          >
            <LogoutIcon className="h-5 w-5 shrink-0" />
            {expanded ? <span className="truncate">Sign out</span> : null}
          </button>
        </form>
      </div>
    </aside>
  );
}
