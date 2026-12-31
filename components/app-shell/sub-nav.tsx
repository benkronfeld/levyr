"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDownIcon, PanelLeftIcon } from "lucide-react";

import { SlidingPill } from "@/components/common/sliding-pill";
import { useSlidingPill } from "@/lib/use-sliding-pill";
import { usePrefetchPages } from "@/lib/use-prefetch-pages";
import { cn } from "@/lib/utils";
import { InboxUnreadBadge, useInboxUnread } from "./inbox-unread";
import { useRememberedHref } from "@/lib/lists/last-list";
import { isNavChildActive, sectionForPathname } from "./nav-config";
import {
  SidebarSlotTarget,
  useSidebarSlotContent,
} from "./sidebar-slot";

const CHILD_LINK =
  "rounded-md text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1";

const STACKED_ACTIVE = "font-medium text-foreground";
const STACKED_INACTIVE = "text-muted-foreground hover:text-foreground";

/** Pages the app has and the public demo does not. */
const APP_ONLY_PAGES = new Set(["/settings/health"]);

export function SubNav({ demo = false }: { demo?: boolean }) {
  const pathname = usePathname();
  const rememberedHref = useRememberedHref();
  const section = sectionForPathname(pathname);
  const hasPanel = useSidebarSlotContent();
  const { count: unreadCount } = useInboxUnread();
  const pages = (section?.children ?? []).filter(
    (child) => !demo || !APP_ONLY_PAGES.has(child.href),
  );
  // Every page of this section, so none of them is waited for.
  usePrefetchPages(pages.map((child) => rememberedHref(child.href)));
  const [listsOpen, setListsOpen] = useState(false);
  // Desktop only. Lives here so it holds while moving between pages.
  const [collapsed, setCollapsed] = useState(false);

  const inlineTabs = section?.inlineChildren ? section.children : null;

  const routeHref =
    inlineTabs?.find((child) => isNavChildActive(child, pathname))?.href ?? null;
  // A click moves the pill optimistically so the slide starts immediately;
  // the effect below hands control back to the router once the pathname lands.
  const [optimisticHref, setOptimisticHref] = useState<string | null>(null);
  const activeHref = optimisticHref ?? routeHref;
  const settledPathnameRef = useRef(pathname);

  useEffect(() => {
    // Only reset when the pathname actually settles. The ref guard keeps this
    // to real route changes, so a click that never navigates falls back to the
    // pathname the next time the route does commit.
    if (settledPathnameRef.current === pathname) return;
    settledPathnameRef.current = pathname;
    setOptimisticHref(null);
  }, [pathname]);

  const { pill, tabRefs } = useSlidingPill(
    inlineTabs?.findIndex((child) => child.href === activeHref) ?? -1,
  );

  const hasPages = (section?.children.length ?? 0) > 0;
  if (!section) return null;
  // The column stays put between main pages, so only its contents change.
  // With nothing in it (yet), it is shown on desktop only.
  const empty = !hasPages && !hasPanel;

  const panelLabel = section.key === "dashboard" ? "Chats" : "Lists";

  return (
    // The column narrows to nothing while the panel inside keeps its width, so
    // its content is clipped rather than reflowed. `main` reads data-collapsed.
    <div
      data-collapsed={collapsed}
      className={cn(
        "peer relative shrink-0 md:sticky md:top-0 md:z-10 md:h-screen md:transition-[width] md:duration-200 md:ease-out motion-reduce:transition-none",
        collapsed ? "md:w-0" : "md:w-[12.75rem]",
        empty && "hidden md:block",
      )}
    >
    <div
      className={cn(
        "md:h-full md:overflow-hidden md:transition-[visibility] md:duration-200 motion-reduce:transition-none",
        collapsed && "md:invisible",
      )}
    >
    <aside
      id="sub-nav"
      // Every section's column is the same width.
      className="border-b border-border bg-card px-4 py-2 md:h-full md:w-[12.75rem] md:overflow-y-auto md:border-r md:border-b-0 md:px-3.5 md:pt-0 md:pb-6"
    >
      {/* Level with the logo's row, so what follows lines up with Home. */}
      <div
        aria-hidden="true"
        className="hidden border-b border-border md:-mx-3.5 md:block md:h-16"
      />
      {hasPages ? (
        <nav
          aria-label={`${section.label} pages`}
          // The slider is 36px; this keeps the line under it where it was.
          className={cn("md:mt-4", section.inlineChildren && "md:py-0.5")}
        >
          {section.inlineChildren ? (
            <div className="relative w-fit rounded-lg bg-secondary md:w-full">
              {/*
                Prefetch the sibling table: both Leads routes ship a loading.tsx,
                so having the other table's data already fetched makes the
                People/Companies toggle an instant swap instead of a skeleton
                flash.
              */}
              <ul className="relative flex">
                {section.children.map((child, index) => {
                  const active = child.href === activeHref;
                  return (
                    <li key={child.href} className="md:flex-auto">
                      <Link
                        ref={(element) => {
                          tabRefs.current[index] = element;
                        }}
                        href={rememberedHref(child.href)}
                        prefetch={true}
                        onClick={(event) => {
                          // Modifier clicks open a new tab and never navigate here.
                          if (
                            event.metaKey ||
                            event.ctrlKey ||
                            event.shiftKey ||
                            event.altKey ||
                            event.button !== 0
                          ) {
                            return;
                          }
                          setOptimisticHref(child.href);
                        }}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          // Content-sized tabs: each label has the same side
                          // margins, so "Companies" is wider than "Contacts"
                          // by exactly its extra text width.
                          // One weight for every tab, so none changes width and the
                          // pill's black labels sit exactly on these.
                          "relative z-10 flex h-9 items-center justify-center rounded-lg px-3 font-medium whitespace-nowrap md:px-1.5 md:text-[13px]",
                          CHILD_LINK,
                          "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {child.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
              <SlidingPill
                pill={pill}
                labels={section.children.map((child) => child.label)}
                itemClassName="px-3 md:flex-auto md:px-1.5 md:text-[13px] text-sm"
              />
            </div>
          ) : (
            <>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground md:flex md:h-10 md:items-center">
                {section.label}
              </p>
              {/* Each page sits beside a rail icon, at the rail's spacing. */}
              <ul className="mt-2 flex gap-5 overflow-x-auto md:mt-1 md:block md:space-y-1 md:overflow-visible">
                {pages.map((child) => {
                  const active = isNavChildActive(child, pathname);
                  return (
                    <li key={child.href}>
                      <Link
                        href={rememberedHref(child.href)}
                        prefetch={true}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          CHILD_LINK,
                          "flex shrink-0 items-center justify-between gap-2 py-2 whitespace-nowrap md:h-10 md:py-0 md:whitespace-normal",
                          active ? STACKED_ACTIVE : STACKED_INACTIVE,
                        )}
                      >
                        <span>{child.label}</span>
                        {child.href === "/sequences/inbox" ? (
                          <InboxUnreadBadge count={unreadCount} />
                        ) : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </nav>
      ) : null}

      {hasPanel ? (
        <button
          type="button"
          onClick={() => setListsOpen((open) => !open)}
          aria-expanded={listsOpen}
          className={cn(
            hasPages && "mt-3",
            "flex w-full items-center justify-between rounded-md border border-border px-3 py-2 text-sm font-medium text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none md:hidden",
          )}
        >
          {panelLabel}
          <ChevronDownIcon
            aria-hidden="true"
            className={cn(
              "size-4 text-muted-foreground transition-transform",
              listsOpen && "rotate-180",
            )}
          />
        </button>
      ) : null}

      <div
        className={cn(
          "mt-3",
          hasPages ? "md:mt-3" : "md:mt-4",
          listsOpen ? "block" : "hidden md:block",
        )}
      >
        <SidebarSlotTarget />
      </div>
    </aside>
    </div>
      {/* Rides the column's edge, and stays on screen once it has closed. */}
      <button
        type="button"
        onClick={() => setCollapsed((value) => !value)}
        aria-label="Toggle sidebar"
        aria-expanded={!collapsed}
        aria-controls="sub-nav"
        title="Toggle sidebar"
        className={cn(
          "absolute top-4 hidden size-8 items-center justify-center rounded-md text-muted-foreground transition-[right,color] duration-200 ease-out hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none md:flex",
          collapsed ? "-right-11" : "right-2",
        )}
      >
        <PanelLeftIcon aria-hidden="true" className="size-5" />
      </button>
    </div>
  );
}
