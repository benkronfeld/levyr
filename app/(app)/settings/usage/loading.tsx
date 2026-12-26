export default function UsageLoading() {
  return (
    <div
      role="status"
      aria-label="Loading"
      className="mx-auto flex w-full max-w-3xl flex-col gap-8"
    >
      <span className="sr-only">Loading</span>
      <div className="flex min-h-[3.0625rem] items-center border-b border-border pb-3">
        <div className="h-6 w-24 animate-pulse rounded bg-secondary" />
      </div>
      <div>
        <div className="h-5 w-28 animate-pulse rounded bg-secondary" />
        <div className="mt-3 h-8 w-64 animate-pulse rounded bg-secondary" />
        <div className="mt-3 h-2 animate-pulse rounded-full bg-secondary" />
      </div>
      <div className="flex flex-col gap-3">
        <div className="h-5 w-44 animate-pulse rounded bg-secondary" />
        {Array.from({ length: 4 }).map((_, row) => (
          <div key={row} className="flex gap-3 py-3">
            <div className="h-6 w-24 animate-pulse rounded bg-secondary" />
            <div className="h-6 flex-1 animate-pulse rounded bg-secondary" />
            <div className="h-6 w-16 animate-pulse rounded bg-secondary" />
          </div>
        ))}
      </div>
    </div>
  );
}
