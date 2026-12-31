import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { isDemo } from "@/lib/demo/mode";

export const metadata: Metadata = { title: "Intelligence" };

export default function IntelligencePage() {
  // The demo has no Intelligence page.
  if (isDemo()) notFound();

  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <h1 className="text-2xl font-medium tracking-tight">On the Horizon.</h1>
    </div>
  );
}
