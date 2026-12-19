import { Card, CardBody, CardHeader } from "../ui/Card";

export function StatusDistributionCard({ title, subtitle, items, emptyMessage }) {
  const total = items.reduce((sum, item) => sum + item.count, 0);

  return (
    <Card>
      <CardHeader title={title} subtitle={subtitle} />
      <CardBody className="space-y-4">
        {total === 0 ? (
          <p className="py-4 text-center text-sm text-slate-500">{emptyMessage}</p>
        ) : (
          <>
            <div
              className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100"
              role="img"
              aria-label={title}
            >
              {items.map((item) => {
                if (item.count === 0) return null;
                const pct = (item.count / total) * 100;
                return (
                  <div
                    key={item.key}
                    className={`${item.barClass} transition-all`}
                    style={{ width: `${pct}%` }}
                    title={`${item.label}: ${item.count} (${pct.toFixed(0)}%)`}
                  />
                );
              })}
            </div>

            <div className="space-y-2.5">
              {items.map((item) => {
                const pct = total > 0 ? Math.round((item.count / total) * 100) : 0;
                return (
                  <div
                    key={item.key}
                    className="flex items-center justify-between text-sm"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${item.dotClass}`}
                        aria-hidden="true"
                      />
                      <span className="text-slate-700">{item.label}</span>
                    </div>
                    <div className="flex items-center gap-2 font-medium text-slate-900">
                      <span>{item.count}</span>
                      <span className="w-10 text-right text-xs font-normal text-slate-400">
                        {pct}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </CardBody>
    </Card>
  );
}
