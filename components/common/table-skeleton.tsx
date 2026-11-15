interface TableSkeletonProps {
  rows?: number;
  columns?: number;
}

export function TableSkeleton({ rows = 5, columns = 4 }: TableSkeletonProps) {
  return (
    <div
      role="status"
      aria-label="Loading"
      className="space-y-2 rounded-md border border-gray-200 p-3"
    >
      <span className="sr-only">Loading</span>
      {Array.from({ length: rows }).map((_, rowIndex) => (
        <div key={rowIndex} className="flex gap-2">
          {Array.from({ length: columns }).map((__, columnIndex) => (
            <div
              key={columnIndex}
              className="h-6 flex-1 animate-pulse rounded bg-gray-100"
            />
          ))}
        </div>
      ))}
    </div>
  );
}
