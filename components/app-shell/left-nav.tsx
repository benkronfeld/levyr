"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRememberedHref } from "@/lib/lists/last-list";
import { AccountMenu, type NavAccount } from "./account-menu";
import { DemoProfileMenu } from "./demo-profile-menu";
import { NAV_ICONS } from "./icons";
import { InboxUnreadBadge, useInboxUnread } from "./inbox-unread";
import { Logo } from "./logo";
import {
  MAIN_NAV_SECTIONS,
  sectionKeyFromPathname,
  type NavSection,
} from "./nav-config";

interface LeftNavProps {
  /** "rail" is the fixed desktop nav; "drawer" is the always-expanded mobile nav. */
  variant?: "rail" | "drawer";
  /** Called after a link is activated (used to close the mobile drawer). */
  onNavigate?: () => void;
  className?: string;
  /** The public demo has its own menu, for its made-up person. */
  demo?: boolean;
  /** The signed-in owner; absent in the demo. */
  account?: NavAccount;
}

const LINK_BASE =
  "flex h-10 items-center rounded-md text-base leading-5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1";

const ACTIVE_LINK = "text-foreground";
const INACTIVE_LINK = "text-muted-foreground hover:text-foreground";

const LOGO_LINK =
  "flex items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1";

const LABEL = "truncate whitespace-nowrap";

export function LeftNav({
  variant = "rail",
  onNavigate,
  className = "",
  demo = false,
  account,
}: LeftNavProps) {
  const pathname = usePathname();
  const { count: unreadCount } = useInboxUnread();
  const rememberedHref = useRememberedHref();

  const isRail = variant === "rail";
  // The desktop rail is permanently condensed to icons; only the mobile drawer
  // shows icon + name.
  const expanded = !isRail;
  const activeKey = sectionKeyFromPathname(pathname);

  function renderSection(section: NavSection) {
    const Icon = NAV_ICONS[section.icon];
    const active = section.key === activeKey;
    // Unread replies live under Sequences; the badge stays on the rail icon
    // even when the Inbox sub-nav is not on screen.
    const unread = section.key === "sequences" ? unreadCount : 0;
    return (
      <li key={section.key}>
        <Link
          href={rememberedHref(section.href)}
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
            <InboxUnreadBadge count={unread} className="absolute -right-[8.5px] -top-[6.5px]" />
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
    ? `fixed inset-y-0 left-0 z-30 hidden w-16 flex-col overflow-hidden border-r border-border bg-card md:flex ${className}`
    : `flex h-full w-44 flex-col overflow-hidden bg-card ${className}`;

  return (
    <aside aria-label="Primary" className={containerClasses}>
      <div
        className={`flex h-16 shrink-0 items-center border-b border-border ${
          expanded ? "gap-3 pl-[18px] pr-4" : "justify-center"
        }`}
      >
        <Link
          href="/dashboard"
          aria-label="Levyr — Dashboard"
          onClick={onNavigate}
          className={LOGO_LINK}
        >
          <Logo expanded={expanded} priority />
        </Link>
      </div>

      <nav aria-label="Main" className="mt-3 min-h-0 flex-1 overflow-y-auto py-1">
        <ul className="space-y-1">{/* The demo has no Intelligence page. */}
          {MAIN_NAV_SECTIONS.filter(
            (section) => !demo || section.key !== "intelligence",
          ).map(renderSection)}</ul>
      </nav>

      <div className="mt-auto shrink-0 border-t border-border py-2">
        <div className="flex">
          {demo ? (
            <DemoProfileMenu expanded={expanded} />
          ) : account ? (
            <AccountMenu
              account={account}
              expanded={expanded}
              onNavigate={onNavigate}
            />
          ) : null}
        </div>
      </div>
    </aside>
  );
}
