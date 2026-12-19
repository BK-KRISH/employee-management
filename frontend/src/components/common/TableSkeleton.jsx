export function TableSkeleton({ rows = 5, columns = 5 }) {
  return (
    <div
      role="status"
      aria-label="Loading table data"
      className="divide-y divide-slate-100 p-4"
    >
      {Array.from({ length: rows }).map((_, rowIdx) => (
        <div
          key={rowIdx}
          className="grid gap-4 py-3.5"
          style={{
            gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
          }}
        >
          {Array.from({ length: columns }).map((__, colIdx) => (
            <div
              key={colIdx}
              className="h-4 animate-pulse rounded bg-slate-200/70"
            />
          ))}
        </div>
      ))}
    </div>
  );
}
