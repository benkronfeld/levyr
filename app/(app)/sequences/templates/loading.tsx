export default function TemplatesLoading() {
  return (
    <div role="status" aria-label="Loading" className="flex flex-col gap-4">
      <span className="sr-only">Loading</span>
      <div className="flex items-center justify-between gap-3 min-h-[3.0625rem] border-b border-border pb-3">
        <div className="h-5 w-32 animate-pulse rounded bg-secondary" />
        <div className="h-9 w-32 animate-pulse rounded bg-secondary" />
      </div>

      <div
        aria-hidden="true"
        className="flex flex-col"
      >
        <div className="flex items-center gap-8 px-3 pb-2">
          <div className="h-3 max-w-32 flex-1 animate-pulse rounded bg-secondary" />
          <div className="hidden h-3 w-16 shrink-0 sm:block animate-pulse rounded bg-secondary" />
          <div className="size-4 shrink-0" />
        </div>
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="flex items-center gap-8 px-3 py-4">
            <div className="min-w-0 flex-1 space-y-2">
              <div className="h-6 w-1/3 animate-pulse rounded bg-secondary" />
              <div className="h-4 w-2/3 animate-pulse rounded bg-secondary" />
            </div>
            <div className="hidden h-4 w-28 shrink-0 sm:block animate-pulse rounded bg-secondary" />
            <div className="size-4 shrink-0 animate-pulse rounded bg-secondary" />
          </div>
        ))}
      </div>
    </div>
  );
}
