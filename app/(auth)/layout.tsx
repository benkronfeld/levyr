import type { ReactNode } from "react";

/** Centered, nav-free wrapper for the login screen. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-12 text-foreground">
      <div className="w-full max-w-sm">{children}</div>
    </main>
  );
}
