export default function DefaultsLoading() {
  return (
    <div
      role="status"
      aria-label="Loading"
      className="mx-auto flex w-full max-w-3xl flex-col gap-5"
    >
      <span className="sr-only">Loading</span>
      <div className="flex flex-wrap items-center gap-3 border-b border-border pb-3">
        <div className="h-6 w-24 animate-pulse rounded bg-secondary" />
        <div className="ml-auto h-9 w-20 animate-pulse rounded bg-secondary" />
      </div>
      <div className="h-28 animate-pulse rounded-lg bg-secondary" />
      <div className="h-32 animate-pulse rounded-lg bg-secondary" />
      <div className="h-40 animate-pulse rounded-lg bg-secondary" />
    </div>
  );
}
