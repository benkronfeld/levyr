"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isNavChildActive, sectionForPathname } from "./nav-config";

const ACTIVE_CHILD = "bg-accent/10 font-medium text-accent";
const INACTIVE_CHILD = "text-gray-600 hover:bg-gray-100 hover:text-black";

const CHILD_LINK =
  "rounded-md text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1";

export function SubNav() {
  const pathname = usePathname();
  const section = sectionForPathname(pathname);

  // Finder has no sub-pages; sections without children render no second column.
  if (!section || section.children.length === 0) return null;

  return (
    <>
      {/* Mobile: horizontal scroll strip below the top bar. */}
      <div className="border-b border-gray-200 bg-white px-3 py-2 md:hidden">
        <nav aria-label={`${section.label} pages`} className="-mx-1 flex gap-1 overflow-x-auto">
          {section.children.map((child) => {
            const active = isNavChildActive(child, pathname);
            return (
              <Link
                key={child.href}
                href={child.href}
                aria-current={active ? "page" : undefined}
                className={`${CHILD_LINK} shrink-0 whitespace-nowrap px-3 py-1.5 ${
                  active ? ACTIVE_CHILD : INACTIVE_CHILD
                }`}
              >
                {child.label}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Desktop: second column between the rail and the page content. */}
      <aside className="hidden w-56 shrink-0 border-r border-gray-200 bg-white md:sticky md:top-0 md:block md:h-screen md:overflow-y-auto">
        <div className="px-4 pb-2 pt-6">
          <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
            {section.label}
          </p>
        </div>
        <nav aria-label={`${section.label} pages`} className="px-2 pb-6">
          <ul className="space-y-1">
            {section.children.map((child) => {
              const active = isNavChildActive(child, pathname);
              return (
                <li key={child.href}>
                  <Link
                    href={child.href}
                    aria-current={active ? "page" : undefined}
                    className={`${CHILD_LINK} block px-3 py-2 ${
                      active ? ACTIVE_CHILD : INACTIVE_CHILD
                    }`}
                  >
                    {child.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </aside>
    </>
  );
}
