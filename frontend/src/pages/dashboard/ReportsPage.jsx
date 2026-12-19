import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { dashboardService } from "../../services/dashboardService";
import { projectService } from "../../services/projectService";
import { extractApiErrorMessage } from "../../utils/errors";
import {
  APPROVAL_STATUS_BADGES,
  formatApprovalStatus,
  formatDisplayDate,
  formatProjectStatus,
  PROJECT_STATUS_BADGES,
} from "../../utils/projects";
import { StateMessage } from "../../components/common/StateMessage";
import { TableSkeleton } from "../../components/common/TableSkeleton";
import { KpiCard } from "../../components/dashboard/KpiCard";
import { StatusDistributionCard } from "../../components/dashboard/StatusDistributionCard";
import { Button } from "../../components/ui/Button";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";

export function ReportsPage() {
  const [summary, setSummary] = useState(null);
  const [projects, setProjects] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  const loadReports = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage("");
    try {
      const [summaryData, projectsData] = await Promise.all([
        dashboardService.getSummary(),
        projectService.list({ limit: 100, offset: 0 }),
      ]);
      setSummary(summaryData);
      setProjects(projectsData.items || []);
    } catch (error) {
      setErrorMessage(extractApiErrorMessage(error, "Failed to load reports."));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Company Reports
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Organization-wide project delivery, approval status, and task completion metrics.
          </p>
        </div>
        <Button variant="secondary" onClick={loadReports} disabled={isLoading}>
          <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {errorMessage ? (
        <StateMessage
          variant="error"
          title="Unable to load reports"
          message={errorMessage}
          actionLabel="Retry"
          onAction={loadReports}
        />
      ) : isLoading ? (
        <TableSkeleton rows={6} columns={5} />
      ) : (
        <>
          {summary && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <KpiCard
                title="Active Employees"
                value={summary.active_employees ?? 0}
                subtitle={`of ${summary.total_employees ?? 0} total`}
              />
              <KpiCard
                title="Active Projects"
                value={summary.active_projects ?? 0}
                subtitle={`of ${summary.total_projects ?? 0} total`}
              />
              <KpiCard
                title="Completed Tasks"
                value={summary.completed_tasks ?? 0}
                subtitle={`of ${summary.total_tasks ?? 0} total`}
              />
              <KpiCard
                title="Overdue Tasks"
                value={summary.overdue_tasks ?? 0}
                subtitle="Requires attention"
              />
            </div>
          )}

          {summary && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <StatusDistributionCard
                title="Project Status Breakdown"
                counts={summary.project_status_counts || {}}
              />
              <StatusDistributionCard
                title="Task Status Breakdown"
                counts={summary.task_status_counts || {}}
              />
            </div>
          )}

          <Card>
            <CardHeader>
              <h2 className="text-base font-semibold text-slate-900">
                Project Portfolio Summary
              </h2>
            </CardHeader>
            <CardBody className="overflow-x-auto p-0">
              {projects.length === 0 ? (
                <div className="p-6">
                  <StateMessage
                    title="No projects available"
                    message="Create a project to see portfolio metrics."
                  />
                </div>
              ) : (
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Project</th>
                      <th className="px-4 py-3">Primary Manager</th>
                      <th className="px-4 py-3">Approval</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Progress</th>
                      <th className="px-4 py-3">Timeline</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {projects.map((proj) => (
                      <tr key={proj.id}>
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {proj.name}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {proj.manager?.full_name || "—"}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${
                              APPROVAL_STATUS_BADGES[proj.approval_status] ||
                              APPROVAL_STATUS_BADGES.pending
                            }`}
                          >
                            {formatApprovalStatus(proj.approval_status)}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${
                              PROJECT_STATUS_BADGES[proj.status] ||
                              PROJECT_STATUS_BADGES.planning
                            }`}
                          >
                            {formatProjectStatus(proj.status)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {Math.round(proj.progress_percentage ?? 0)}%
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500">
                          {formatDisplayDate(proj.start_date)} –{" "}
                          {formatDisplayDate(proj.end_date)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardBody>
          </Card>
        </>
      )}
    </div>
  );
}
