import type { ComponentProps, ReactNode } from "react";

/**
 * The dashboard's page layout, shared by the app, the demo and the loading
 * skeleton so the chatbox and its greeting sit in the same place in all three.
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
          started conversation reaches further down the screen. The footnote
          sits low, dipping into the page's bottom padding until then. */}
      <div className="flex h-12 shrink-0 flex-col justify-end md:h-8 md:translate-y-6 md:in-[:has([data-started])]:h-7 md:in-[:has([data-started])]:translate-y-0 md:in-[:has([data-started])]:pb-2">
        {footnote}
      </div>
    </div>
  );
}
