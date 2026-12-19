import { Link } from "react-router-dom";
import { formatProjectStatus, PROJECT_STATUS_BADGES } from "../../utils/projects";
import { Card, CardBody, CardHeader } from "../ui/Card";

export function ProjectProgressCard({ title, subtitle, projects }) {
  return (
    <Card>
      <CardHeader
        title={title}
        subtitle={subtitle}
        action={
          <Link
            to="/projects"
            className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
          >
            View all →
          </Link>
        }
      />
      <CardBody>
        {projects.length === 0 ? (
          <p className="py-4 text-center text-sm text-slate-500">
            No projects available to display.
          </p>
        ) : (
          <div className="space-y-4">
            {projects.slice(0, 6).map((proj) => {
              const progress = Math.min(
                100,
                Math.max(0, Number(proj.progress_percentage || 0))
              );
              const badgeStyle =
                PROJECT_STATUS_BADGES[proj.status] ||
                PROJECT_STATUS_BADGES.planning;

              return (
                <div key={proj.id} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <Link
                      to={`/projects/${proj.id}`}
                      className="truncate font-medium text-slate-900 hover:text-indigo-600"
                    >
                      {proj.name}
                    </Link>
                    <div className="flex shrink-0 items-center gap-2">
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${badgeStyle}`}
                      >
                        {formatProjectStatus(proj.status)}
                      </span>
                      <span className="w-10 text-right text-xs font-semibold text-slate-700">
                        {progress.toFixed(0)}%
                      </span>
                    </div>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-indigo-600 transition-all"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
