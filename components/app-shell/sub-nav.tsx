"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDownIcon } from "lucide-react";

import { useIsomorphicLayoutEffect } from "@/lib/use-isomorphic-layout-effect";
import { cn } from "@/lib/utils";
import { InboxUnreadBadge, useInboxUnread } from "./inbox-unread";
import { isNavChildActive, sectionForPathname } from "./nav-config";
import {
  SidebarSlotTarget,
  useSidebarSlotContent,
} from "./sidebar-slot";

const CHILD_LINK =
  "rounded-md text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1";

const STACKED_ACTIVE = "bg-secondary font-medium text-foreground";
const STACKED_INACTIVE = "text-muted-foreground hover:bg-accent hover:text-foreground";

// In the segmented control the sliding pill supplies the white accent, so the
// active tab only keeps its text treatment.
const TAB_ACTIVE = "font-medium text-black";
const TAB_INACTIVE = "text-muted-foreground hover:text-foreground";

export function SubNav() {
  const pathname = usePathname();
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

  // The pill is sized to the active label plus equal horizontal padding, so
  // "Companies" gets a wider rectangle than "People" with the same margins.
  const [pill, setPill] = useState<{ left: number; width: number } | null>(
    null,
  );
  const [measureTick, setMeasureTick] = useState(0);
  const tabRefs = useRef<(HTMLAnchorElement | null)[]>([]);

  useIsomorphicLayoutEffect(() => {
    const index =
      inlineTabs?.findIndex((child) => child.href === activeHref) ?? -1;
    const tab = index >= 0 ? tabRefs.current[index] : null;
    if (!tab) return;

    const next = { left: tab.offsetLeft, width: tab.offsetWidth };
    setPill((current) =>
      current !== null &&
      current.left === next.left &&
      current.width === next.width
        ? current
        : next,
    );
  }, [activeHref, inlineTabs, measureTick]);

  useEffect(() => {
    const remeasure = () => setMeasureTick((tick) => tick + 1);
    window.addEventListener("resize", remeasure);
    let cancelled = false;
    if (document.fonts) {
      void document.fonts.ready.then(() => {
        if (!cancelled) remeasure();
      });
    }
    return () => {
      cancelled = true;
      window.removeEventListener("resize", remeasure);
    };
  }, []);

  // Sections without children render no second column.
  if (!section || section.children.length === 0) return null;

  // Leads and Sequences use a narrower column on desktop so the workspace
  // beside them gets more room; Settings keeps its wider column. Both are
  // 1.05x the standard Tailwind values (12.6rem / 16.8rem).
  const compact = section.key === "leads" || section.key === "sequences";

  return (
    <aside
      className={cn(
        "shrink-0 border-b border-border bg-card px-3 py-2 md:sticky md:top-0 md:h-screen md:overflow-y-auto md:border-r md:border-b-0 md:py-6",
        compact ? "md:w-[12.6rem] md:px-3" : "md:w-[16.8rem] md:px-4",
      )}
    >
      <nav aria-label={`${section.label} pages`}>
        {section.inlineChildren ? (
          <div className="relative w-fit rounded-lg bg-secondary p-1">
            {/*
              Prefetch the sibling table: both Leads routes ship a loading.tsx,
              so having the other table's data already fetched makes the
              People/Companies toggle an instant swap instead of a skeleton
              flash.
            */}
            <ul className="relative flex gap-1">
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
                  <li key={child.href}>
                    <Link
                      ref={(element) => {
                        tabRefs.current[index] = element;
                      }}
                      href={child.href}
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
                        "relative z-10 flex h-8 items-center justify-center rounded-md px-2.5 whitespace-nowrap md:text-[13px]",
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
            <p className="px-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {section.label}
            </p>
            <ul className="mt-2 flex gap-1 overflow-x-auto md:block md:space-y-1 md:overflow-visible">
              {section.children.map((child) => {
                const active = isNavChildActive(child, pathname);
                return (
                  <li key={child.href}>
                    <Link
                      href={child.href}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        CHILD_LINK,
                        "flex shrink-0 items-center justify-between gap-2 px-3 py-2 whitespace-nowrap md:whitespace-normal",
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

      {hasPanel ? (
        <button
          type="button"
          onClick={() => setListsOpen((open) => !open)}
          aria-expanded={listsOpen}
          className="mt-3 flex w-full items-center justify-between rounded-md border border-border px-3 py-2 text-sm font-medium text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none md:hidden"
        >
          Lists
          <ChevronDownIcon
            aria-hidden="true"
            className={cn(
              "size-4 text-muted-foreground transition-transform",
              listsOpen && "rotate-180",
            )}
          />
        </button>
      ) : null}

      <div className={cn("mt-3 md:mt-6", listsOpen ? "block" : "hidden md:block")}>
        <SidebarSlotTarget />
      </div>
    </aside>
  );
}
