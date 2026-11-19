export default function SequenceDetailLoading() {
  return (
    <div role="status" aria-label="Loading" className="flex flex-col gap-4">
      <span className="sr-only">Loading sequence</span>

      <div
        aria-hidden="true"
        className="flex flex-col gap-3 border-b border-gray-200 pb-3"
      >
        <div className="h-4 w-28 animate-pulse rounded bg-gray-100" />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-2">
            <div className="h-6 w-56 max-w-full animate-pulse rounded bg-gray-100" />
            <div className="h-4 w-80 max-w-full animate-pulse rounded bg-gray-100" />
          </div>
          <div className="flex items-center gap-2">
            <div className="h-8 w-20 animate-pulse rounded bg-gray-100" />
            <div className="h-8 w-20 animate-pulse rounded bg-gray-100" />
          </div>
        </div>
      </div>

      <div aria-hidden="true" className="flex gap-4 border-b border-gray-200">
        {Array.from({ length: 4 }, (_, index) => (
          <div
            key={index}
            className="h-8 w-24 animate-pulse rounded-t bg-gray-100"
          />
        ))}
      </div>

      <div
        aria-hidden="true"
        className="rounded-lg border border-gray-200 bg-white p-4"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="space-y-2">
              <div className="h-3 w-24 animate-pulse rounded bg-gray-100" />
              <div className="h-4 w-40 max-w-full animate-pulse rounded bg-gray-100" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
