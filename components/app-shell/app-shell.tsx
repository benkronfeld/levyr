"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { NavAccount } from "./account-menu";
import { CloseIcon, MenuIcon } from "./icons";
import { HealthBanner } from "./health-banner";
import { InboxUnreadProvider } from "./inbox-unread";
import { LeftNav } from "./left-nav";
import { PageLoader } from "./page-loader";
import { Logo } from "./logo";
import { SubNav } from "./sub-nav";

interface AppShellProps {
  children: ReactNode;
  /** The public demo has no Health page or banner. */
  demo?: boolean;
  account?: NavAccount;
}

const MOBILE_ICON_BUTTON =
  "inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1";

export function AppShell({ children, demo = false, account }: AppShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);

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
    <InboxUnreadProvider>
      <div className="min-h-screen bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-card focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-foreground focus:shadow"
      >
        Skip to content
      </a>

      <LeftNav variant="rail" demo={demo} account={account} />

      <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-border bg-card px-3 md:hidden">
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
          href="/dashboard"
          aria-label="Levyr — Dashboard"
          className="flex items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
        >
          <Logo expanded priority />
        </Link>
      </header>

      <div className="md:pl-16">
        <div className="md:flex md:min-h-screen">
          <SubNav demo={demo} />
          <main
            id="main-content"
            // A closed side column leaves its button here; keep clear of it.
            className="relative min-w-0 flex-1 px-4 py-6 md:px-8 md:py-10 md:[--gutter:2rem] md:[--top-lift:2.5rem] md:transition-[padding] md:duration-200 md:ease-out md:peer-data-[collapsed=true]:pl-14 md:peer-data-[collapsed=true]:[--gutter:3.5rem] md:has-[>[role=alert]]:[--top-lift:0px] motion-reduce:transition-none"
          >
            {demo ? null : <HealthBanner />}
            {children}
            <PageLoader />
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
            className="absolute inset-y-0 left-0 flex w-44 flex-col bg-card shadow-xl"
          >
            <button
              ref={closeButtonRef}
              type="button"
              onClick={closeDrawer}
              aria-label="Close navigation"
              // No ring around an X: keyboard focus brightens it instead.
              className={`${MOBILE_ICON_BUTTON} absolute right-2 top-3 z-10 focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:text-foreground`}
            >
              <CloseIcon />
            </button>
            <LeftNav
              variant="drawer"
              demo={demo}
              account={account}
              onNavigate={closeDrawer}
              className="min-h-0 flex-1"
            />
          </div>
        </div>
      ) : null}
      </div>
    </InboxUnreadProvider>
  );
}
