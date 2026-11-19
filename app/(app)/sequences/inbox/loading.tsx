export default function InboxLoading() {
  return (
    <div role="status" aria-label="Loading" className="flex flex-col gap-3">
      <span className="sr-only">Loading</span>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-gray-200 pb-3">
        <div className="h-6 w-20 animate-pulse rounded bg-gray-100" />
        <div className="h-4 w-16 animate-pulse rounded bg-gray-100" />
        <div className="ml-auto h-9 w-44 shrink-0 animate-pulse rounded bg-gray-100" />
      </div>
      <div className="grid items-start gap-4 md:grid-cols-[22rem_minmax(0,1fr)]">
        <div className="space-y-2 rounded-lg border border-gray-200 bg-white p-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="h-16 animate-pulse rounded bg-gray-100"
            />
          ))}
        </div>
        <div className="h-96 animate-pulse rounded-lg bg-gray-100" />
      </div>
    </div>
  );
}
