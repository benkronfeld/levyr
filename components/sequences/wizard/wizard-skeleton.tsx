/**
 * Loading pulse shared by the new/edit wizard routes. Mirrors the header,
 * stage indicator, and stage cards so the swap is visually quiet.
 */
export function WizardSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading"
      className="mx-auto flex w-full max-w-5xl flex-col gap-4"
    >
      <span className="sr-only">Loading</span>

      <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
        <div className="flex items-center gap-3">
          <div className="size-7 animate-pulse rounded-md bg-secondary" />
          <div className="space-y-1.5">
            <div className="h-5 w-40 animate-pulse rounded bg-secondary" />
            <div className="h-3 w-28 animate-pulse rounded bg-secondary" />
          </div>
        </div>
        <div className="h-5 w-14 animate-pulse rounded-sm bg-secondary" />
      </div>

      <div
        aria-hidden="true"
        className="flex items-center gap-2 overflow-hidden border-b border-border pb-3"
      >
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="flex items-center gap-2">
            {index > 0 ? (
              <div className="size-4 rounded bg-secondary" />
            ) : null}
            <div className="flex items-center gap-2 rounded-md px-2 py-1.5">
              <div className="size-6 animate-pulse rounded-full bg-secondary" />
              <div className="h-4 w-20 animate-pulse rounded bg-secondary" />
            </div>
          </div>
        ))}
      </div>

      <div aria-hidden="true" className="flex flex-col gap-4">
        <div className="rounded-lg border border-border bg-card p-5">
          <div className="h-4 w-32 animate-pulse rounded bg-secondary" />
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <div className="h-4 w-16 animate-pulse rounded bg-secondary" />
              <div className="h-9 w-full animate-pulse rounded bg-secondary" />
            </div>
            <div className="space-y-2">
              <div className="h-4 w-20 animate-pulse rounded bg-secondary" />
              <div className="h-9 w-full animate-pulse rounded bg-secondary" />
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-border bg-card p-5">
          <div className="h-4 w-24 animate-pulse rounded bg-secondary" />
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {Array.from({ length: 6 }, (_, index) => (
              <div key={index} className="flex items-center gap-2 py-1.5">
                <div className="size-4 animate-pulse rounded bg-secondary" />
                <div className="h-4 w-2/3 animate-pulse rounded bg-secondary" />
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-lg border border-border bg-card p-5">
          <div className="flex items-center justify-between gap-3">
            <div className="h-4 w-16 animate-pulse rounded bg-secondary" />
            <div className="h-4 w-24 animate-pulse rounded bg-secondary" />
          </div>
          <div className="mt-4 space-y-3">
            {Array.from({ length: 4 }, (_, index) => (
              <div key={index} className="flex items-center gap-3 py-1">
                <div className="size-4 animate-pulse rounded bg-secondary" />
                <div className="h-4 w-1/3 animate-pulse rounded bg-secondary" />
                <div className="h-4 w-1/4 animate-pulse rounded bg-secondary" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
