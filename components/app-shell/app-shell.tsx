"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { BeastModeProvider, BeastModeVideo, useBeastMode } from "./beast-mode";
import { CloseIcon, MenuIcon } from "./icons";
import { LeftNav } from "./left-nav";
import { Logo } from "./logo";
import { SubNav } from "./sub-nav";

interface AppShellProps {
  children: ReactNode;
}

const MOBILE_ICON_BUTTON =
  "inline-flex h-9 w-9 items-center justify-center rounded-md text-gray-600 transition-colors hover:bg-gray-100 hover:text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1";

export function AppShell({ children }: AppShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const beast = useBeastMode();

  useEffect(() => {
    if (!drawerOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setDrawerOpen(false);
        return;
      }
      if (event.key !== "Tab" || !drawerRef.current) return;

      const focusable = drawerRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [drawerOpen]);

  function closeDrawer() {
    setDrawerOpen(false);
  }

  return (
    <BeastModeProvider active={beast.active}>
      <div className="min-h-screen bg-white text-black">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-black focus:shadow"
        >
          Skip to content
        </a>

        <LeftNav variant="rail" onLogoTap={beast.onLogoTap} />

        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-gray-200 bg-white px-3 md:hidden">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open navigation"
            aria-expanded={drawerOpen}
            aria-controls="mobile-navigation"
            className={MOBILE_ICON_BUTTON}
          >
            <MenuIcon />
          </button>
          <Link
            href="/leads"
            aria-label="Gatherer — People"
            onClick={beast.onLogoTap}
            className="flex items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
          >
            <Logo expanded priority />
          </Link>
        </header>

        <div className="md:pl-16">
          <div className="md:flex md:min-h-screen">
            <SubNav />
            <main
              id="main-content"
              className="min-w-0 flex-1 px-4 py-6 md:px-8 md:py-10"
            >
              {children}
            </main>
          </div>
        </div>

        {drawerOpen ? (
          <div className="fixed inset-0 z-40 md:hidden">
            <button
              type="button"
              tabIndex={-1}
              aria-label="Close navigation"
              onClick={closeDrawer}
              className="absolute inset-0 h-full w-full bg-black/40"
            />
            <div
              ref={drawerRef}
              id="mobile-navigation"
              role="dialog"
              aria-modal="true"
              aria-label="Navigation"
              className="absolute inset-y-0 left-0 flex w-44 flex-col bg-white shadow-xl"
            >
              <button
                ref={closeButtonRef}
                type="button"
                onClick={closeDrawer}
                aria-label="Close navigation"
                className={`${MOBILE_ICON_BUTTON} absolute right-2 top-3 z-10`}
              >
                <CloseIcon />
              </button>
              <LeftNav
                variant="drawer"
                onNavigate={closeDrawer}
                onLogoTap={beast.onLogoTap}
                className="min-h-0 flex-1"
              />
            </div>
          </div>
        ) : null}

        {beast.videoVisible ? <BeastModeVideo onEnded={beast.endVideo} /> : null}
      </div>
    </BeastModeProvider>
  );
}
