export default function DefaultsLoading() {
  return (
    <div
      role="status"
      aria-label="Loading"
      className="mx-auto flex w-full max-w-3xl flex-col gap-7"
    >
      <span className="sr-only">Loading</span>
      <div className="flex flex-wrap items-center gap-3 min-h-[3.0625rem] border-b border-border pb-3">
        <div className="h-6 w-24 animate-pulse rounded bg-secondary" />
        <div className="ml-auto h-9 w-20 animate-pulse rounded bg-secondary" />
      </div>
      <div className="space-y-3">
        <div className="h-4 w-24 animate-pulse rounded bg-secondary" />
        <div className="h-9 animate-pulse rounded-md bg-secondary" />
      </div>
      <div className="-mt-4 space-y-6">
        <div className="space-y-3">
          <div className="h-4 w-24 animate-pulse rounded bg-secondary" />
          <div className="h-5 animate-pulse rounded bg-secondary" />
        </div>
        <div className="grid gap-7 sm:grid-cols-2">
          <div className="h-16 animate-pulse rounded-md bg-secondary" />
          <div className="h-16 animate-pulse rounded-md bg-secondary" />
        </div>
      </div>
      <div className="space-y-3">
        <div className="h-4 w-24 animate-pulse rounded bg-secondary" />
        <div className="h-9 animate-pulse rounded-md bg-secondary" />
      </div>
      <div className="grid gap-7 sm:grid-cols-2">
        <div className="h-16 animate-pulse rounded-md bg-secondary" />
        <div className="h-16 animate-pulse rounded-md bg-secondary" />
      </div>
    </div>
  );
}
