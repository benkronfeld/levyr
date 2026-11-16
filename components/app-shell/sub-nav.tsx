"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDownIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { isNavChildActive, sectionForPathname } from "./nav-config";
import {
  SidebarSlotTarget,
  useSidebarSlotContent,
} from "./sidebar-slot";

const CHILD_LINK =
  "rounded-md text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1";

const STACKED_ACTIVE = "bg-gray-100 font-medium text-black";
const STACKED_INACTIVE = "text-gray-600 hover:bg-gray-50 hover:text-black";

// In the segmented control the sliding pill supplies the white background, so
// the active tab only keeps its text treatment.
const TAB_ACTIVE = "font-medium text-black";
const TAB_INACTIVE = "text-gray-600 hover:text-black";

export function SubNav() {
  const pathname = usePathname();
  const section = sectionForPathname(pathname);
  const hasPanel = useSidebarSlotContent();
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

  // Two equal columns: the pill is half the content width, offset by the p-1
  // padding and the gap-1 gutter. CSS geometry keeps it exactly centered in
  // each tab without DOM measurement, so it cannot drift between routes.
  const activeIndex = Math.max(
    0,
    inlineTabs?.findIndex((child) => child.href === activeHref) ?? 0,
  );

  // Finder has no sub-pages; sections without children render no second column.
  if (!section || section.children.length === 0) return null;

  // Leads and Sequences use a narrower column on desktop so the workspace
  // beside them gets more room; Settings keeps its wider column. Both are
  // 1.05x the standard Tailwind values (12.6rem / 16.8rem).
  const compact = section.key === "leads" || section.key === "sequences";

  return (
    <aside
      className={cn(
        "shrink-0 border-b border-gray-200 bg-white px-3 py-2 md:sticky md:top-0 md:h-screen md:overflow-y-auto md:border-r md:border-b-0 md:py-6",
        compact ? "md:w-[12.6rem] md:px-3" : "md:w-[16.8rem] md:px-4",
      )}
    >
      <nav aria-label={`${section.label} pages`}>
        {section.inlineChildren ? (
          <div className="relative rounded-lg bg-gray-100 p-1">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-1 bottom-1 rounded-md bg-white shadow-sm transition-transform duration-200 ease-out motion-reduce:transition-none"
              style={{
                left: "0.375rem",
                width: "calc((100% - 0.75rem) / 2 - 0.25rem)",
                transform:
                  activeIndex === 0
                    ? "translateX(0)"
                    : "translateX(calc(100% + 0.5rem))",
              }}
            />
            {/*
              Prefetch the sibling table: both Leads routes ship a loading.tsx,
              so having the other table's data already fetched makes the
              People/Companies toggle an instant swap instead of a skeleton
              flash.
            */}
            <ul className="relative grid grid-cols-2 gap-1">
              {section.children.map((child) => {
                const active = child.href === activeHref;
                return (
                  <li key={child.href}>
                    <Link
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
                        // The segmented control sits in the narrow column on
                        // desktop: 13px labels and tighter padding keep
                        // "Companies" inside its 78px tab with a small margin.
                        "relative z-10 flex h-8 items-center justify-center rounded-md px-2 whitespace-nowrap md:px-0.5 md:text-[13px]",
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
            <p className="px-2 text-xs font-medium uppercase tracking-wide text-gray-500">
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
                        "block shrink-0 px-3 py-2 whitespace-nowrap md:whitespace-normal",
                        active ? STACKED_ACTIVE : STACKED_INACTIVE,
                      )}
                    >
                      {child.label}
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
          className="mt-3 flex w-full items-center justify-between rounded-md border border-gray-200 px-3 py-2 text-sm font-medium text-black focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none md:hidden"
        >
          Lists
          <ChevronDownIcon
            aria-hidden="true"
            className={cn(
              "size-4 text-gray-500 transition-transform",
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
