import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  FolderKanban,
  ListChecks,
  Loader2,
  RefreshCw,
  Users,
} from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { dashboardService } from "../../services/dashboardService";
import { employeeService } from "../../services/employeeService";
import { projectService } from "../../services/projectService";
import { taskService } from "../../services/taskService";
import { extractApiErrorMessage } from "../../utils/errors";
import { formatDisplayDate } from "../../utils/projects";
import { formatTaskStatus, TASK_STATUS_BADGES } from "../../utils/tasks";
import { StateMessage } from "../../components/common/StateMessage";
import { KpiCard } from "../../components/dashboard/KpiCard";
import { ProjectProgressCard } from "../../components/dashboard/ProjectProgressCard";
import { StatusDistributionCard } from "../../components/dashboard/StatusDistributionCard";
import { Button } from "../../components/ui/Button";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";

function countOverdue(tasks) {
  const today = new Date().toISOString().slice(0, 10);
  return tasks.filter(
    (t) => t.status !== "done" && t.due_date && t.due_date < today
  ).length;
}

function buildTaskStatusItems(countsByStatus) {
  return [
    {
      key: "todo",
      label: "To Do",
      count: countsByStatus.todo || 0,
      barClass: "bg-slate-400",
      dotClass: "bg-slate-400",
    },
    {
      key: "in_progress",
      label: "In Progress",
      count: countsByStatus.in_progress || 0,
      barClass: "bg-indigo-600",
      dotClass: "bg-indigo-600",
    },
    {
      key: "in_review",
      label: "In Review",
      count: countsByStatus.in_review || 0,
      barClass: "bg-amber-500",
      dotClass: "bg-amber-500",
    },
    {
      key: "done",
      label: "Done",
      count: countsByStatus.done || 0,
      barClass: "bg-emerald-500",
      dotClass: "bg-emerald-500",
    },
  ];
}

function buildProjectStatusItems(projects) {
  const counts = {
    planning: 0,
    active: 0,
    on_hold: 0,
    completed: 0,
    archived: 0,
  };
  projects.forEach((p) => {
    if (p.status in counts) counts[p.status] += 1;
  });

  return [
    {
      key: "planning",
      label: "Planning",
      count: counts.planning,
      barClass: "bg-slate-400",
      dotClass: "bg-slate-400",
    },
    {
      key: "active",
      label: "Active",
      count: counts.active,
      barClass: "bg-indigo-600",
      dotClass: "bg-indigo-600",
    },
    {
      key: "on_hold",
      label: "On Hold",
      count: counts.on_hold,
      barClass: "bg-amber-500",
      dotClass: "bg-amber-500",
    },
    {
      key: "completed",
      label: "Completed",
      count: counts.completed,
      barClass: "bg-emerald-500",
      dotClass: "bg-emerald-500",
    },
    {
      key: "archived",
      label: "Archived",
      count: counts.archived,
      barClass: "bg-zinc-400",
      dotClass: "bg-zinc-400",
    },
  ];
}

export function DashboardPage() {
  const { user, role } = useAuth();
  const isAdmin = role === "admin";
  const isManager = role === "manager";
  const isEmployee = role === "employee";

  const [summary, setSummary] = useState(null);
  const [projects, setProjects] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [totalEmployees, setTotalEmployees] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  const loadDashboard = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage("");
    try {
      const [summaryData, projectsData] = await Promise.all([
        dashboardService.getSummary(),
        projectService.list({ limit: 100, offset: 0 }),
      ]);
      const projList = projectsData.items || [];
      setSummary(summaryData);
      setProjects(projList);

      if (isAdmin) {
        const [empRes, ...taskResults] = await Promise.all([
          employeeService.list({ limit: 1, offset: 0 }),
          ...projList.map((p) =>
            taskService.listByProject(p.id, { limit: 100, offset: 0 })
          ),
        ]);
        setTotalEmployees(empRes.total ?? summaryData.total_active_employees);
        setTasks(taskResults.flatMap((r) => r.items || []));
      } else if (isManager) {
        const taskResults = await Promise.all(
          projList.map((p) =>
            taskService.listByProject(p.id, { limit: 100, offset: 0 })
          )
        );
        setTasks(taskResults.flatMap((r) => r.items || []));
      } else {
        const myTasksRes = await taskService.listMyTasks({ limit: 100, offset: 0 });
        setTasks(myTasksRes.items || []);
      }
    } catch (error) {
      setErrorMessage(
        extractApiErrorMessage(error, "Failed to load dashboard metrics.")
      );
    } finally {
      setIsLoading(false);
    }
  }, [isAdmin, isManager]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const taskStatusCounts = useMemo(() => {
    if (isEmployee && summary?.tasks_by_status) {
      return summary.tasks_by_status;
    }
    const counts = { todo: 0, in_progress: 0, in_review: 0, done: 0 };
    tasks.forEach((t) => {
      if (t.status in counts) counts[t.status] += 1;
    });
    return counts;
  }, [isEmployee, summary, tasks]);

  const overdueCount = useMemo(() => {
    if (isEmployee && summary) return summary.overdue_tasks;
    return countOverdue(tasks);
  }, [isEmployee, summary, tasks]);

  const upcomingDeadlines = useMemo(() => {
    return tasks
      .filter((t) => t.status !== "done" && t.due_date)
      .sort((a, b) => a.due_date.localeCompare(b.due_date))
      .slice(0, 5);
  }, [tasks]);

  const averageProjectProgress = useMemo(() => {
    if (projects.length === 0) return 0;
    const sum = projects.reduce(
      (acc, p) => acc + Number(p.progress_percentage || 0),
      0
    );
    return Math.round(sum / projects.length);
  }, [projects]);

  const projectStatusItems = useMemo(
    () => buildProjectStatusItems(projects),
    [projects]
  );
  const taskStatusItems = useMemo(
    () => buildTaskStatusItems(taskStatusCounts),
    [taskStatusCounts]
  );

  if (isLoading) {
    return (
      <div className="flex items-center justify-center gap-2.5 py-24 text-sm text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
        <span>Loading dashboard...</span>
      </div>
    );
  }

  if (errorMessage || !summary) {
    return (
      <StateMessage
        type="error"
        title="Unable to load dashboard"
        description={errorMessage || "Dashboard summary is unavailable."}
        action={
          <Button variant="secondary" size="sm" onClick={loadDashboard}>
            Retry
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Welcome back, {user?.full_name || "User"}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {isAdmin
              ? "Organization-wide workforce, project, and task overview."
              : isManager
              ? "Overview of projects you manage and team task progress."
              : "Your assigned tasks, upcoming deadlines, and project progress."}
          </p>
        </div>

        <Button variant="secondary" size="sm" onClick={loadDashboard}>
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Refresh
        </Button>
      </div>

      {isAdmin && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            title="Active Employees"
            value={summary.total_active_employees}
            subtitle={
              totalEmployees !== null
                ? `${totalEmployees} total accounts`
                : undefined
            }
            icon={Users}
            accent="indigo"
          />
          <KpiCard
            title="Projects"
            value={summary.total_projects}
            subtitle={`${summary.active_projects} active · ${summary.completed_projects} completed`}
            icon={FolderKanban}
            accent="emerald"
          />
          <KpiCard
            title="Active Tasks"
            value={summary.total_active_tasks}
            subtitle={`${summary.completed_tasks} completed · ${
              summary.total_active_tasks - summary.completed_tasks
            } pending`}
            icon={ListChecks}
            accent="amber"
          />
          <KpiCard
            title="Overdue Tasks"
            value={overdueCount}
            subtitle={`Avg project progress: ${averageProjectProgress}%`}
            icon={AlertTriangle}
            accent={overdueCount > 0 ? "rose" : "slate"}
          />
        </div>
      )}

      {isManager && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            title="Owned Projects"
            value={summary.owned_projects}
            subtitle={`${summary.active_projects} active · ${summary.completed_projects} completed`}
            icon={FolderKanban}
            accent="indigo"
          />
          <KpiCard
            title="Total Tasks"
            value={summary.total_tasks_in_owned_projects}
            subtitle={`Avg project progress: ${averageProjectProgress}%`}
            icon={ListChecks}
            accent="slate"
          />
          <KpiCard
            title="Completed Tasks"
            value={summary.completed_tasks}
            subtitle="Across your managed projects"
            icon={CheckCircle2}
            accent="emerald"
          />
          <KpiCard
            title="Pending Tasks"
            value={summary.pending_tasks}
            subtitle={`${overdueCount} overdue`}
            icon={Clock}
            accent={overdueCount > 0 ? "rose" : "amber"}
          />
        </div>
      )}

      {isEmployee && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            title="Assigned Tasks"
            value={summary.assigned_tasks}
            subtitle={`${summary.member_projects} assigned project(s)`}
            icon={ListChecks}
            accent="indigo"
          />
          <KpiCard
            title="In Progress"
            value={taskStatusCounts.in_progress || 0}
            subtitle={`${taskStatusCounts.todo || 0} to do · ${
              taskStatusCounts.in_review || 0
            } in review`}
            icon={Clock}
            accent="amber"
          />
          <KpiCard
            title="Completed Tasks"
            value={summary.completed_tasks}
            subtitle="Tasks marked done"
            icon={CheckCircle2}
            accent="emerald"
          />
          <KpiCard
            title="Overdue Tasks"
            value={summary.overdue_tasks}
            subtitle="Past due date and not done"
            icon={AlertTriangle}
            accent={summary.overdue_tasks > 0 ? "rose" : "slate"}
          />
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <StatusDistributionCard
          title="Task Status Distribution"
          subtitle="Breakdown across workflow states"
          items={taskStatusItems}
          emptyMessage="No active tasks to visualize yet."
        />

        {isAdmin || isManager ? (
          <StatusDistributionCard
            title="Project Status Overview"
            subtitle={
              isAdmin
                ? "Company-wide project lifecycle distribution"
                : "Status distribution of projects you manage"
            }
            items={projectStatusItems}
            emptyMessage="No projects to visualize yet."
          />
        ) : (
          <Card>
            <CardHeader
              title="Upcoming Deadlines"
              subtitle="Your earliest non-completed due dates"
              action={
                <Link
                  to="/tasks"
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                >
                  Open My Tasks →
                </Link>
              }
            />
            <CardBody>
              {upcomingDeadlines.length === 0 ? (
                <p className="py-4 text-center text-sm text-slate-500">
                  No upcoming task deadlines.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {upcomingDeadlines.map((task) => {
                    const badge =
                      TASK_STATUS_BADGES[task.status] || TASK_STATUS_BADGES.todo;
                    return (
                      <li
                        key={task.id}
                        className="flex items-center justify-between gap-3 py-2.5 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-slate-900">
                            {task.title}
                          </p>
                          <p className="flex items-center gap-1 text-xs text-slate-500">
                            <CalendarClock className="h-3.5 w-3.5 text-slate-400" />
                            Due {formatDisplayDate(task.due_date)}
                          </p>
                        </div>
                        <span
                          className={`inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge}`}
                        >
                          {formatTaskStatus(task.status)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardBody>
          </Card>
        )}
      </div>

      <ProjectProgressCard
        title={isAdmin ? "Project Progress" : isManager ? "My Managed Projects" : "My Assigned Projects"}
        subtitle="Completion percentage derived from active tasks"
        projects={projects}
      />
    </div>
  );
}
