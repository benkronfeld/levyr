export default function EditTemplateLoading() {
  return (
    <div role="status" aria-label="Loading" className="flex flex-col gap-4">
      <span className="sr-only">Loading</span>
      <div className="mx-auto flex min-h-[3.0625rem] w-full max-w-3xl flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div className="h-6 w-40 animate-pulse rounded bg-secondary" />
        <div className="flex items-center gap-2">
          <div className="h-9 w-20 animate-pulse rounded bg-secondary" />
          <div className="h-9 w-24 animate-pulse rounded bg-secondary" />
          <div className="h-9 w-20 animate-pulse rounded bg-secondary" />
        </div>
      </div>

      <div aria-hidden="true" className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        <div className="space-y-2">
          <div className="h-4 w-28 animate-pulse rounded bg-secondary" />
          <div className="h-9 w-full animate-pulse rounded bg-secondary" />
        </div>

        <div className="overflow-hidden rounded-lg border border-border">
          <div className="border-b border-border px-4 py-3">
            <div className="h-5 w-1/2 animate-pulse rounded bg-secondary" />
          </div>
          <div className="flex gap-2 border-b border-border px-3 py-2">
            {Array.from({ length: 8 }, (_, index) => (
              <div
                key={index}
                className="size-6 animate-pulse rounded bg-secondary"
              />
            ))}
          </div>
          <div className="min-h-[320px] px-4 py-3">
            <div className="h-4 w-2/3 animate-pulse rounded bg-secondary" />
          </div>
          <div className="flex items-center gap-2 border-t border-border px-3 py-2">
            <div className="h-8 w-36 animate-pulse rounded bg-secondary" />
            <div className="h-4 w-64 max-w-full animate-pulse rounded bg-secondary" />
          </div>
        </div>
      </div>
    </div>
  );
}
