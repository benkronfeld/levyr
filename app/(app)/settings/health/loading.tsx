export default function HealthLoading() {
  return (
    <div
      role="status"
      aria-label="Loading"
      className="mx-auto flex w-full max-w-3xl flex-col gap-8"
    >
      <span className="sr-only">Loading</span>
      <div className="min-h-[3.0625rem] border-b border-border pb-3">
        <div className="h-6 w-24 animate-pulse rounded bg-secondary" />
      </div>
      {Array.from({ length: 4 }).map((_, section) => (
        <div key={section} className="flex flex-col gap-3">
          <div className="h-5 w-28 animate-pulse rounded bg-secondary" />
          <div className="h-6 animate-pulse rounded bg-secondary" />
          <div className="h-6 w-2/3 animate-pulse rounded bg-secondary" />
        </div>
      ))}
    </div>
  );
}
