"use client";

import type { ReactNode } from "react";

import { installDemoFetch } from "@/lib/demo/router";

/**
 * Wraps the app shell on the public demo: answers the app's API calls in the
 * tab.
 */
export function DemoShell({ children }: { children: ReactNode }) {
  // During render, not in an effect: the shell's own effects fetch on mount.
  installDemoFetch();

  return children;
}
