export default function SequenceDetailLoading() {
  return (
    <div role="status" aria-label="Loading" className="flex flex-col gap-4">
      <span className="sr-only">Loading sequence</span>

      <div
        aria-hidden="true"
        className="rounded-lg border border-border bg-card p-4"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="space-y-2">
              <div className="h-3 w-24 animate-pulse rounded bg-secondary" />
              <div className="h-4 w-40 max-w-full animate-pulse rounded bg-secondary" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
