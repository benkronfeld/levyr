import type { ReactNode } from "react";

import { PhoneGate } from "@/components/phone-gate";

/** Centered, nav-free wrapper for the login screen. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <PhoneGate>
      <main className="flex min-h-svh items-center justify-center bg-background px-4 py-12 text-foreground">
        <div className="w-full max-w-xs">{children}</div>
      </main>
    </PhoneGate>
  );
}
