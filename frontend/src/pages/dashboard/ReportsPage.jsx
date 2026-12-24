import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FolderKanban,
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import { employeeService } from "../../services/employeeService";
import { projectService } from "../../services/projectService";
import { taskService } from "../../services/taskService";
import { extractApiErrorMessage } from "../../utils/errors";
import {
  APPROVAL_STATUS_BADGES,
  APPROVAL_STATUS_OPTIONS,
  formatApprovalStatus,
  formatDisplayDate,
  formatProjectPriority,
  formatProjectStatus,
  PROJECT_PRIORITY_BADGES,
  PROJECT_STATUS_BADGES,
  PROJECT_STATUS_OPTIONS,
} from "../../utils/projects";
import {
  formatTaskPriority,
  formatTaskStatus,
  TASK_PRIORITY_BADGES,
  TASK_STATUS_BADGES,
} from "../../utils/tasks";
import { StateMessage } from "../../components/common/StateMessage";
import { TableSkeleton } from "../../components/common/TableSkeleton";
import { KpiCard } from "../../components/dashboard/KpiCard";
import { StatusDistributionCard } from "../../components/dashboard/StatusDistributionCard";
import { Button } from "../../components/ui/Button";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";

const PAGE_LIMIT = 100;
const MS_PER_DAY = 86400000;

function getLocalTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseIsoCalendarUtcMs(isoDate) {
  if (!isoDate || typeof isoDate !== "string") return null;
  const parts = isoDate.slice(0, 10).split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  return Date.UTC(parts[0], parts[1] - 1, parts[2]);
}

function calculateDaysOverdue(dueDateStr, todayIso) {
  const dueMs = parseIsoCalendarUtcMs(dueDateStr);
  const todayMs = parseIsoCalendarUtcMs(todayIso);
  if (dueMs === null || todayMs === null || dueMs >= todayMs) return 0;
  return Math.round((todayMs - dueMs) / MS_PER_DAY);
}

function isTaskOverdue(task, todayIso) {
  return Boolean(task?.due_date) && task.due_date < todayIso && task.status !== "done";
}

function escapeCsvCell(value) {
  const str = value === null || value === undefined ? "" : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadCsv(filename, headers, rows) {
  const lines = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((row) => row.map(escapeCsvCell).join(",")),
  ];
  const csvContent = `\uFEFF${lines.join("\r\n")}`;
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

async function fetchAllPaginated(fetcher) {
  const all = [];
  let offset = 0;
  let total = Infinity;

  while (all.length < total) {
    const res = await fetcher({ limit: PAGE_LIMIT, offset });
    const items = res?.items || [];
    total = res?.total ?? items.length;
    all.push(...items);
    if (items.length < PAGE_LIMIT) break;
    offset += PAGE_LIMIT;
  }

  return all;
}

function buildTaskStatusItems(tasks) {
  const counts = { todo: 0, in_progress: 0, in_review: 0, done: 0 };
  tasks.forEach((t) => {
    if (t.status in counts) counts[t.status] += 1;
  });

  return [
    {
      key: "todo",
      label: "To Do",
      count: counts.todo,
      barClass: "bg-slate-400",
      dotClass: "bg-slate-400",
    },
    {
      key: "in_progress",
      label: "In Progress",
      count: counts.in_progress,
      barClass: "bg-indigo-600",
      dotClass: "bg-indigo-600",
    },
    {
      key: "in_review",
      label: "In Review",
      count: counts.in_review,
      barClass: "bg-amber-500",
      dotClass: "bg-amber-500",
    },
    {
      key: "done",
      label: "Done",
      count: counts.done,
      barClass: "bg-emerald-500",
      dotClass: "bg-emerald-500",
    },
  ];
}

function buildTaskPriorityItems(tasks) {
  const counts = { low: 0, medium: 0, high: 0, critical: 0 };
  tasks.forEach((t) => {
    if (t.priority in counts) counts[t.priority] += 1;
  });

  return [
    {
      key: "low",
      label: "Low",
      count: counts.low,
      barClass: "bg-slate-400",
      dotClass: "bg-slate-400",
    },
    {
      key: "medium",
      label: "Medium",
      count: counts.medium,
      barClass: "bg-sky-500",
      dotClass: "bg-sky-500",
    },
    {
      key: "high",
      label: "High",
      count: counts.high,
      barClass: "bg-orange-500",
      dotClass: "bg-orange-500",
    },
    {
      key: "critical",
      label: "Critical",
      count: counts.critical,
      barClass: "bg-rose-600",
      dotClass: "bg-rose-600",
    },
  ];
}

export function ReportsPage() {
  const [projects, setProjects] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [activeUsers, setActiveUsers] = useState([]);
  const [taskWarning, setTaskWarning] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  const [approvalFilter, setApprovalFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [managerFilter, setManagerFilter] = useState("");

  const todayIso = getLocalTodayIso();

  const loadReports = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage("");
    setTaskWarning("");
    try {
      const [projectList, userList] = await Promise.all([
        fetchAllPaginated((params) => projectService.list(params)),
        fetchAllPaginated((params) =>
          employeeService.list({ is_active: true, ...params })
        ),
      ]);
      setProjects(projectList);
      setActiveUsers(userList);

      if (projectList.length === 0) {
        setTasks([]);
        return;
      }

      const taskResults = await Promise.allSettled(
        projectList.map((proj) =>
          fetchAllPaginated((params) => taskService.listByProject(proj.id, params))
        )
      );

      const deduped = new Map();
      let failedCount = 0;
      taskResults.forEach((result) => {
        if (result.status === "fulfilled") {
          result.value.forEach((task) => {
            if (task?.id && !deduped.has(task.id)) {
              deduped.set(task.id, task);
            }
          });
        } else {
          failedCount += 1;
        }
      });

      setTasks(Array.from(deduped.values()));
      if (failedCount > 0) {
        setTaskWarning(
          `Task metrics could not be loaded for ${failedCount} project${
            failedCount === 1 ? "" : "s"
          }.`
        );
      }
    } catch (error) {
      setErrorMessage(extractApiErrorMessage(error, "Failed to load reports."));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const managerOptions = useMemo(() => {
    const map = new Map();
    activeUsers
      .filter((u) => u.role === "manager")
      .forEach((u) => map.set(u.id, u.full_name));
    projects.forEach((p) => {
      if (p.manager_id && p.manager?.full_name && !map.has(p.manager_id)) {
        map.set(p.manager_id, p.manager.full_name);
      }
    });
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [activeUsers, projects]);

  const activeEmployees = useMemo(
    () =>
      activeUsers
        .filter((u) => u.role === "employee")
        .sort((a, b) => a.full_name.localeCompare(b.full_name)),
    [activeUsers]
  );

  const filteredProjects = useMemo(() => {
    return projects.filter((proj) => {
      if (approvalFilter && proj.approval_status !== approvalFilter) return false;
      if (statusFilter && proj.status !== statusFilter) return false;
      if (managerFilter && proj.manager_id !== managerFilter) return false;
      return true;
    });
  }, [projects, approvalFilter, statusFilter, managerFilter]);

  const filteredProjectMap = useMemo(() => {
    const map = new Map();
    filteredProjects.forEach((p) => map.set(p.id, p));
    return map;
  }, [filteredProjects]);

  const filteredTasks = useMemo(
    () => tasks.filter((t) => filteredProjectMap.has(t.project_id)),
    [tasks, filteredProjectMap]
  );

  const executiveSummary = useMemo(() => {
    const projectCount = filteredProjects.length;
    const avgCompletion =
      projectCount === 0
        ? 0
        : Math.round(
            filteredProjects.reduce(
              (acc, p) => acc + Number(p.progress_percentage || 0),
              0
            ) / projectCount
          );
    const totalTasks = filteredTasks.length;
    const completedTasks = filteredTasks.filter((t) => t.status === "done").length;
    const taskCompletionRate =
      totalTasks === 0 ? 0 : Math.round((completedTasks / totalTasks) * 100);
    const overdueCount = filteredTasks.filter((t) =>
      isTaskOverdue(t, todayIso)
    ).length;
    const pendingApprovals = filteredProjects.filter(
      (p) => p.approval_status === "pending"
    ).length;

    return {
      projectCount,
      avgCompletion,
      totalTasks,
      completedTasks,
      taskCompletionRate,
      overdueCount,
      pendingApprovals,
    };
  }, [filteredProjects, filteredTasks, todayIso]);

  const projectMetricsMap = useMemo(() => {
    const map = new Map();
    filteredProjects.forEach((p) => {
      map.set(p.id, {
        total: 0,
        completed: 0,
        todo: 0,
        in_progress: 0,
        in_review: 0,
        overdue: 0,
      });
    });

    filteredTasks.forEach((t) => {
      const stats = map.get(t.project_id);
      if (!stats) return;
      stats.total += 1;
      if (t.status === "done") stats.completed += 1;
      if (t.status === "todo") stats.todo += 1;
      if (t.status === "in_progress") stats.in_progress += 1;
      if (t.status === "in_review") stats.in_review += 1;
      if (isTaskOverdue(t, todayIso)) stats.overdue += 1;
    });
    return map;
  }, [filteredProjects, filteredTasks, todayIso]);

  const taskStatusItems = useMemo(
    () => buildTaskStatusItems(filteredTasks),
    [filteredTasks]
  );

  const taskPriorityItems = useMemo(
    () => buildTaskPriorityItems(filteredTasks),
    [filteredTasks]
  );

  const teamWorkloadRows = useMemo(() => {
    const statsByEmployee = new Map();
    activeEmployees.forEach((emp) => {
      statsByEmployee.set(emp.id, {
        id: emp.id,
        name: emp.full_name,
        assigned: 0,
        todo: 0,
        in_progress: 0,
        in_review: 0,
        completed: 0,
        overdue: 0,
      });
    });

    filteredTasks.forEach((t) => {
      if (!t.assignee_id) return;
      const row = statsByEmployee.get(t.assignee_id);
      if (!row) return;
      row.assigned += 1;
      if (t.status === "todo") row.todo += 1;
      if (t.status === "in_progress") row.in_progress += 1;
      if (t.status === "in_review") row.in_review += 1;
      if (t.status === "done") row.completed += 1;
      if (isTaskOverdue(t, todayIso)) row.overdue += 1;
    });

    return Array.from(statsByEmployee.values());
  }, [activeEmployees, filteredTasks, todayIso]);

  const overdueRows = useMemo(() => {
    return filteredTasks
      .filter((t) => isTaskOverdue(t, todayIso))
      .map((t) => {
        const proj = filteredProjectMap.get(t.project_id);
        return {
          ...t,
          projectName: proj?.name || "—",
          assigneeName: t.assignee?.full_name || "Unassigned",
          daysOverdue: calculateDaysOverdue(t.due_date, todayIso),
        };
      })
      .sort((a, b) => b.daysOverdue - a.daysOverdue);
  }, [filteredTasks, filteredProjectMap, todayIso]);

  const hasActiveFilters = Boolean(approvalFilter || statusFilter || managerFilter);

  const handleResetFilters = () => {
    setApprovalFilter("");
    setStatusFilter("");
    setManagerFilter("");
  };

  const handleExportPortfolio = () => {
    downloadCsv(
      "ats-project-portfolio.csv",
      [
        "Project Name",
        "Primary Manager",
        "Backup Manager",
        "Approval Status",
        "Operational Status",
        "Priority",
        "Completed Tasks",
        "Total Tasks",
        "Overdue Tasks",
        "Progress Percentage",
        "Start Date",
        "Expected End Date",
      ],
      filteredProjects.map((proj) => {
        const m = projectMetricsMap.get(proj.id) || {
          completed: 0,
          total: 0,
          overdue: 0,
        };
        return [
          proj.name,
          proj.manager?.full_name || "—",
          proj.backup_manager?.full_name || "—",
          formatApprovalStatus(proj.approval_status),
          formatProjectStatus(proj.status),
          formatProjectPriority(proj.priority),
          m.completed,
          m.total,
          m.overdue,
          `${Math.round(proj.progress_percentage ?? 0)}%`,
          proj.start_date || "",
          proj.end_date || "",
        ];
      })
    );
  };

  const handleExportTaskPerformance = () => {
    downloadCsv(
      "ats-task-performance.csv",
      [
        "Project",
        "Total Tasks",
        "Completed",
        "To Do",
        "In Progress",
        "In Review",
        "Overdue",
        "Completion Rate",
      ],
      filteredProjects.map((proj) => {
        const m = projectMetricsMap.get(proj.id) || {
          total: 0,
          completed: 0,
          todo: 0,
          in_progress: 0,
          in_review: 0,
          overdue: 0,
        };
        const rate = m.total === 0 ? 0 : Math.round((m.completed / m.total) * 100);
        return [
          proj.name,
          m.total,
          m.completed,
          m.todo,
          m.in_progress,
          m.in_review,
          m.overdue,
          `${rate}%`,
        ];
      })
    );
  };

  const handleExportTeamWorkload = () => {
    downloadCsv(
      "ats-team-workload.csv",
      [
        "Employee Name",
        "Assigned Tasks",
        "To Do",
        "In Progress",
        "In Review",
        "Completed",
        "Overdue",
      ],
      teamWorkloadRows.map((row) => [
        row.name,
        row.assigned,
        row.todo,
        row.in_progress,
        row.in_review,
        row.completed,
        row.overdue,
      ])
    );
  };

  const handleExportOverdue = () => {
    downloadCsv(
      "ats-overdue-analysis.csv",
      [
        "Task Title",
        "Project",
        "Assigned Employee",
        "Priority",
        "Status",
        "Due Date",
        "Days Overdue",
      ],
      overdueRows.map((row) => [
        row.title,
        row.projectName,
        row.assigneeName,
        formatTaskPriority(row.priority),
        formatTaskStatus(row.status),
        row.due_date || "",
        row.daysOverdue,
      ])
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Company Reports
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Analytical portfolio, task performance, team workload, and overdue
            reporting workspace.
          </p>
        </div>
        <Button variant="secondary" onClick={loadReports} disabled={isLoading}>
          <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      <Card>
        <CardBody className="flex flex-wrap items-end gap-4 p-4">
          <div className="min-w-[180px] flex-1 space-y-1">
            <label
              htmlFor="report-approval-filter"
              className="block text-xs font-medium text-slate-600"
            >
              Project Approval Status
            </label>
            <select
              id="report-approval-filter"
              value={approvalFilter}
              onChange={(e) => setApprovalFilter(e.target.value)}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            >
              <option value="">All Approval Statuses</option>
              {APPROVAL_STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-[180px] flex-1 space-y-1">
            <label
              htmlFor="report-status-filter"
              className="block text-xs font-medium text-slate-600"
            >
              Operational Project Status
            </label>
            <select
              id="report-status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            >
              <option value="">All Operational Statuses</option>
              {PROJECT_STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-[180px] flex-1 space-y-1">
            <label
              htmlFor="report-manager-filter"
              className="block text-xs font-medium text-slate-600"
            >
              Primary Manager
            </label>
            <select
              id="report-manager-filter"
              value={managerFilter}
              onChange={(e) => setManagerFilter(e.target.value)}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            >
              <option value="">All Managers</option>
              {managerOptions.map((mgr) => (
                <option key={mgr.id} value={mgr.id}>
                  {mgr.name}
                </option>
              ))}
            </select>
          </div>

          <Button
            variant="secondary"
            onClick={handleResetFilters}
            disabled={!hasActiveFilters}
          >
            <RotateCcw className="h-4 w-4" />
            Reset Filters
          </Button>
        </CardBody>
      </Card>

      {errorMessage ? (
        <StateMessage
          type="error"
          title="Unable to load reports"
          description={errorMessage}
          action={
            <Button variant="secondary" size="sm" onClick={loadReports}>
              Retry
            </Button>
          }
        />
      ) : isLoading ? (
        <TableSkeleton rows={6} columns={6} />
      ) : (
        <>
          {taskWarning && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <span>{taskWarning}</span>
            </div>
          )}

          <section aria-labelledby="exec-summary-heading" className="space-y-3">
            <div>
              <h2
                id="exec-summary-heading"
                className="text-base font-semibold text-slate-900"
              >
                Executive Summary
              </h2>
              <p className="text-xs text-slate-500">
                Derived across {executiveSummary.projectCount} filtered project
                {executiveSummary.projectCount === 1 ? "" : "s"} and{" "}
                {executiveSummary.totalTasks} active task
                {executiveSummary.totalTasks === 1 ? "" : "s"}.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <KpiCard
                title="Avg Project Completion"
                value={`${executiveSummary.avgCompletion}%`}
                subtitle={`Across ${executiveSummary.projectCount} project${
                  executiveSummary.projectCount === 1 ? "" : "s"
                }`}
                icon={FolderKanban}
                accent="indigo"
              />
              <KpiCard
                title="Overdue Tasks"
                value={executiveSummary.overdueCount}
                subtitle="Past due date and not done"
                icon={AlertTriangle}
                accent={executiveSummary.overdueCount > 0 ? "rose" : "slate"}
              />
              <KpiCard
                title="Task Completion Rate"
                value={`${executiveSummary.taskCompletionRate}%`}
                subtitle={`${executiveSummary.completedTasks} of ${executiveSummary.totalTasks} tasks done`}
                icon={CheckCircle2}
                accent="emerald"
              />
              <KpiCard
                title="Pending Project Approvals"
                value={executiveSummary.pendingApprovals}
                subtitle="Awaiting Admin review"
                icon={ClipboardCheck}
                accent="amber"
              />
            </div>
          </section>

          <Card>
            <CardHeader
              title="Project Portfolio"
              subtitle="Governance, ownership, task counts, and timeline breakdown"
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleExportPortfolio}
                  disabled={filteredProjects.length === 0}
                >
                  <Download className="h-3.5 w-3.5" />
                  Export CSV
                </Button>
              }
            />
            <CardBody className="overflow-x-auto p-0">
              {filteredProjects.length === 0 ? (
                <div className="p-6">
                  <StateMessage
                    type="empty"
                    title="No projects match the selected filters"
                    description="Adjust or reset filters to view project portfolio metrics."
                  />
                </div>
              ) : (
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Project Name</th>
                      <th className="px-4 py-3">Primary Manager</th>
                      <th className="px-4 py-3">Backup Manager</th>
                      <th className="px-4 py-3">Approval</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Priority</th>
                      <th className="px-4 py-3 text-right">Completed</th>
                      <th className="px-4 py-3 text-right">Total</th>
                      <th className="px-4 py-3 text-right">Overdue</th>
                      <th className="px-4 py-3 text-right">Progress</th>
                      <th className="px-4 py-3">Start Date</th>
                      <th className="px-4 py-3">Expected End</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {filteredProjects.map((proj) => {
                      const m = projectMetricsMap.get(proj.id) || {
                        completed: 0,
                        total: 0,
                        overdue: 0,
                      };
                      return (
                        <tr key={proj.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 font-medium text-slate-900">
                            {proj.name}
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            {proj.manager?.full_name || "—"}
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            {proj.backup_manager?.full_name || "—"}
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
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${
                                PROJECT_PRIORITY_BADGES[proj.priority] ||
                                PROJECT_PRIORITY_BADGES.medium
                              }`}
                            >
                              {formatProjectPriority(proj.priority)}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right text-slate-700">
                            {m.completed}
                          </td>
                          <td className="px-4 py-3 text-right text-slate-700">
                            {m.total}
                          </td>
                          <td className="px-4 py-3 text-right font-medium text-rose-700">
                            {m.overdue}
                          </td>
                          <td className="px-4 py-3 text-right font-medium text-slate-900">
                            {Math.round(proj.progress_percentage ?? 0)}%
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-500">
                            {formatDisplayDate(proj.start_date)}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-500">
                            {formatDisplayDate(proj.end_date)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </CardBody>
          </Card>

          <section aria-labelledby="task-perf-heading" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2
                  id="task-perf-heading"
                  className="text-base font-semibold text-slate-900"
                >
                  Task Performance
                </h2>
                <p className="text-xs text-slate-500">
                  Workflow status, priority mix, and project-level completion
                  rates.
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleExportTaskPerformance}
                disabled={filteredProjects.length === 0}
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </Button>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <StatusDistributionCard
                title="Task Status Distribution"
                subtitle="Workflow breakdown across filtered projects"
                items={taskStatusItems}
                emptyMessage="No tasks in the selected project scope."
              />
              <StatusDistributionCard
                title="Priority Distribution"
                subtitle="Task urgency across filtered projects"
                items={taskPriorityItems}
                emptyMessage="No tasks in the selected project scope."
              />
            </div>

            <Card>
              <CardHeader title="Project-wise Task Performance" />
              <CardBody className="overflow-x-auto p-0">
                {filteredProjects.length === 0 ? (
                  <div className="p-6">
                    <StateMessage
                      type="empty"
                      title="No projects available"
                      description="Adjust filters to inspect project-wise task performance."
                    />
                  </div>
                ) : (
                  <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                    <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Project</th>
                        <th className="px-4 py-3 text-right">Total Tasks</th>
                        <th className="px-4 py-3 text-right">Completed</th>
                        <th className="px-4 py-3 text-right">To Do</th>
                        <th className="px-4 py-3 text-right">In Progress</th>
                        <th className="px-4 py-3 text-right">In Review</th>
                        <th className="px-4 py-3 text-right">Overdue</th>
                        <th className="px-4 py-3 text-right">Completion Rate</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {filteredProjects.map((proj) => {
                        const m = projectMetricsMap.get(proj.id) || {
                          total: 0,
                          completed: 0,
                          todo: 0,
                          in_progress: 0,
                          in_review: 0,
                          overdue: 0,
                        };
                        const rate =
                          m.total === 0
                            ? 0
                            : Math.round((m.completed / m.total) * 100);
                        return (
                          <tr key={proj.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3 font-medium text-slate-900">
                              {proj.name}
                            </td>
                            <td className="px-4 py-3 text-right text-slate-700">
                              {m.total}
                            </td>
                            <td className="px-4 py-3 text-right text-emerald-700">
                              {m.completed}
                            </td>
                            <td className="px-4 py-3 text-right text-slate-600">
                              {m.todo}
                            </td>
                            <td className="px-4 py-3 text-right text-indigo-700">
                              {m.in_progress}
                            </td>
                            <td className="px-4 py-3 text-right text-amber-700">
                              {m.in_review}
                            </td>
                            <td className="px-4 py-3 text-right font-medium text-rose-700">
                              {m.overdue}
                            </td>
                            <td className="px-4 py-3 text-right font-semibold text-slate-900">
                              {rate}%
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </CardBody>
            </Card>
          </section>

          <Card>
            <CardHeader
              title="Team Workload"
              subtitle="Active employee task distribution across the filtered project scope"
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleExportTeamWorkload}
                  disabled={teamWorkloadRows.length === 0}
                >
                  <Download className="h-3.5 w-3.5" />
                  Export CSV
                </Button>
              }
            />
            <CardBody className="overflow-x-auto p-0">
              {teamWorkloadRows.length === 0 ? (
                <div className="p-6">
                  <StateMessage
                    type="empty"
                    title="No active employees found"
                    description="Active employees will appear here once added."
                  />
                </div>
              ) : (
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Employee Name</th>
                      <th className="px-4 py-3 text-right">Assigned Tasks</th>
                      <th className="px-4 py-3 text-right">To Do</th>
                      <th className="px-4 py-3 text-right">In Progress</th>
                      <th className="px-4 py-3 text-right">In Review</th>
                      <th className="px-4 py-3 text-right">Completed</th>
                      <th className="px-4 py-3 text-right">Overdue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {teamWorkloadRows.map((row) => (
                      <tr key={row.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {row.name}
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-slate-800">
                          {row.assigned}
                        </td>
                        <td className="px-4 py-3 text-right text-slate-600">
                          {row.todo}
                        </td>
                        <td className="px-4 py-3 text-right text-indigo-700">
                          {row.in_progress}
                        </td>
                        <td className="px-4 py-3 text-right text-amber-700">
                          {row.in_review}
                        </td>
                        <td className="px-4 py-3 text-right text-emerald-700">
                          {row.completed}
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-rose-700">
                          {row.overdue}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Overdue Analysis"
              subtitle="Non-completed tasks past their calendar due date, sorted by severity"
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleExportOverdue}
                  disabled={overdueRows.length === 0}
                >
                  <Download className="h-3.5 w-3.5" />
                  Export CSV
                </Button>
              }
            />
            <CardBody className="overflow-x-auto p-0">
              {overdueRows.length === 0 ? (
                <div className="p-6">
                  <StateMessage
                    type="empty"
                    title="No overdue tasks"
                    description="All tasks in the selected project scope are on schedule or completed."
                  />
                </div>
              ) : (
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Task Title</th>
                      <th className="px-4 py-3">Project</th>
                      <th className="px-4 py-3">Assigned Employee</th>
                      <th className="px-4 py-3">Priority</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Due Date</th>
                      <th className="px-4 py-3 text-right">Days Overdue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {overdueRows.map((row) => (
                      <tr key={row.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {row.title}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {row.projectName}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {row.assigneeName}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${
                              TASK_PRIORITY_BADGES[row.priority] ||
                              TASK_PRIORITY_BADGES.medium
                            }`}
                          >
                            {formatTaskPriority(row.priority)}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${
                              TASK_STATUS_BADGES[row.status] ||
                              TASK_STATUS_BADGES.todo
                            }`}
                          >
                            {formatTaskStatus(row.status)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          {formatDisplayDate(row.due_date)}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-rose-700">
                          {row.daysOverdue}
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
