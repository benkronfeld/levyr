import type { ComponentProps, ReactNode } from "react";

/**
 * The dashboard's page layout, shared by the app, the demo and the loading
 * skeleton so the greeting and chatbox sit in the same place in all three.
 */
export function DashboardFrame({
  children,
  footnote,
  ...props
}: ComponentProps<"div"> & { footnote?: ReactNode }) {
  return (
    <div
      {...props}
      className="flex h-[calc(100dvh-10rem)] w-full flex-col gap-4 md:h-[calc(100dvh-5rem)] md:has-data-started:-mb-10 md:has-data-started:h-[calc(100dvh-2.5rem)]"
    >
      {children}
      {/* Held open when empty, so a footnote does not move the chatbox. A
          started conversation reaches further down the screen. */}
      <div className="h-12 shrink-0 md:h-8 md:in-[:has([data-started])]:h-7">{footnote}</div>
    </div>
  );
}
