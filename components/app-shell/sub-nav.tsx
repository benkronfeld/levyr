"use client";

import { useState } from "react";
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

const TAB_ACTIVE = "bg-white font-medium text-black shadow-sm";
const TAB_INACTIVE = "text-gray-600 hover:text-black";

export function SubNav() {
  const pathname = usePathname();
  const section = sectionForPathname(pathname);
  const hasPanel = useSidebarSlotContent();
  const [listsOpen, setListsOpen] = useState(false);

  // Finder has no sub-pages; sections without children render no second column.
  if (!section || section.children.length === 0) return null;

  return (
    <aside className="shrink-0 border-b border-gray-200 bg-white px-3 py-2 md:sticky md:top-0 md:h-screen md:w-64 md:overflow-y-auto md:border-r md:border-b-0 md:px-4 md:py-6">
      <nav aria-label={`${section.label} pages`}>
        {section.inlineChildren ? (
          <ul className="grid grid-cols-2 gap-1 rounded-lg bg-gray-100 p-1">
            {section.children.map((child) => {
              const active = isNavChildActive(child, pathname);
              return (
                <li key={child.href}>
                  <Link
                    href={child.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex h-8 items-center justify-center rounded-md px-2 whitespace-nowrap",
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
