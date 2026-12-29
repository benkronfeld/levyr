export default function SettingsLoading() {
  return (
    <div
      role="status"
      aria-label="Loading"
      className="mx-auto flex w-full max-w-3xl flex-col gap-8 md:-mt-4"
    >
      <span className="sr-only">Loading</span>
      <div className="flex min-h-[3.0625rem] items-center border-b border-border pb-3">
        <div className="h-6 w-24 animate-pulse rounded bg-secondary" />
        <div className="ml-auto h-9 w-28 animate-pulse rounded bg-secondary" />
      </div>
      <div className="h-44 animate-pulse rounded-lg bg-secondary" />
      <div className="h-28 animate-pulse rounded-lg bg-secondary" />
      <div className="h-40 animate-pulse rounded-lg bg-secondary" />
    </div>
  );
}
