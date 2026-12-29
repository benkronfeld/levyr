export default function HealthLoading() {
  return (
    <div
      role="status"
      aria-label="Loading"
      className="mx-auto flex w-full max-w-3xl flex-col gap-5"
    >
      <span className="sr-only">Loading</span>
      <div className="min-h-[3.0625rem] border-b border-border pb-3">
        <div className="h-6 w-24 animate-pulse rounded bg-secondary" />
      </div>
      {["h-36", "h-24", "h-32"].map((height) => (
        <div key={height} className={`${height} animate-pulse rounded-lg bg-secondary`} />
      ))}
    </div>
  );
}
