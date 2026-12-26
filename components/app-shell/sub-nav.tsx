"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDownIcon } from "lucide-react";

import { useSlidingPill } from "@/lib/use-sliding-pill";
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

// In the segmented control the sliding pill supplies the white accent, so the
// active tab only keeps its text treatment.
const TAB_ACTIVE = "font-medium text-black";
const TAB_INACTIVE = "text-muted-foreground hover:text-foreground";

export function SubNav({ demo = false }: { demo?: boolean }) {
  const pathname = usePathname();
  const rememberedHref = useRememberedHref();
  const section = sectionForPathname(pathname);
  const hasPanel = useSidebarSlotContent();
  const { count: unreadCount } = useInboxUnread();
  const [listsOpen, setListsOpen] = useState(false);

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

  // A section without pages gets the column only when its page fills it (the
  // Dashboard's saved chats).
  const hasPages = (section?.children.length ?? 0) > 0;
  if (!section || (!hasPages && !hasPanel)) return null;

  const panelLabel = section.key === "dashboard" ? "Chats" : "Lists";

  return (
    <aside
      // Every section's column is the same width.
      className="shrink-0 border-b border-border bg-card px-4 py-2 md:sticky md:top-0 md:h-screen md:w-[12.75rem] md:overflow-y-auto md:border-r md:border-b-0 md:px-3.5 md:py-6"
    >
      {hasPages ? (
        <nav aria-label={`${section.label} pages`}>
          {section.inlineChildren ? (
            <div className="relative w-fit rounded-lg bg-secondary p-1 md:w-full">
              {/*
                Prefetch the sibling table: both Leads routes ship a loading.tsx,
                so having the other table's data already fetched makes the
                People/Companies toggle an instant swap instead of a skeleton
                flash.
              */}
              <ul className="relative grid grid-flow-col auto-cols-fr gap-1">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-0 rounded-md bg-foreground shadow-sm transition-all duration-200 ease-out motion-reduce:transition-none"
                  style={{
                    width: pill?.width ?? 0,
                    transform: `translateX(${pill?.left ?? 0}px)`,
                    opacity: pill === null ? 0 : 1,
                  }}
                />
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
                          // Content-sized tabs: the rectangle hugs each label
                          // with the same 10px side padding, so "Companies" is
                          // wider than "People" by exactly its extra text width.
                          "relative z-10 flex h-8 items-center justify-center rounded-md px-1.5 whitespace-nowrap md:text-[13px]",
                          CHILD_LINK,
                          active ? TAB_ACTIVE : TAB_INACTIVE,
                        )}
                      >
                        {child.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : (
            <>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground md:flex md:h-10 md:items-center">
                {section.label}
              </p>
              <ul className="mt-2 flex gap-5 overflow-x-auto md:block md:space-y-1 md:overflow-visible">
                {section.children.filter((child) => !demo || child.href !== "/settings/health").map((child) => {
                  const active = isNavChildActive(child, pathname);
                  return (
                    <li key={child.href}>
                      <Link
                        href={rememberedHref(child.href)}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          CHILD_LINK,
                          "flex shrink-0 items-center justify-between gap-2 py-2 whitespace-nowrap md:whitespace-normal",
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
          hasPages ? "md:mt-6" : "md:mt-0",
          listsOpen ? "block" : "hidden md:block",
        )}
      >
        <SidebarSlotTarget />
      </div>
    </aside>
  );
}
