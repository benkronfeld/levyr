import type { ReactNode } from "react";

import { Logo } from "@/components/app-shell/logo";

/**
 * Levyr has no phone layout yet: phones get a notice in place of the page.
 * Which one shows is decided in CSS (`globals.css`), so neither flashes first.
 */
export function PhoneGate({ children }: { children: ReactNode }) {
  return (
    <>
      <main className="phone-notice min-h-svh flex-col items-center justify-center gap-4 bg-background px-8 text-center text-foreground">
        <Logo expanded priority size={40} />
        <h1 className="mt-4 text-2xl font-medium tracking-tight text-balance">
          Levyr isn&rsquo;t on phones yet
        </h1>
        <p className="max-w-xs text-sm text-balance text-muted-foreground">
          For now, open it on a computer to get to your network and outreach.
        </p>
      </main>
      <div className="phone-gated">{children}</div>
    </>
  );
}
