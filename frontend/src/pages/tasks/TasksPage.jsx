import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRightLeft,
  CheckCircle2,
  Eye,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { useToast } from "../../hooks/useToast";
import { projectService } from "../../services/projectService";
import { taskService } from "../../services/taskService";
import { extractApiErrorMessage } from "../../utils/errors";
import { formatDisplayDate } from "../../utils/projects";
import {
  formatTaskPriority,
  formatTaskStatus,
  getAllowedStatusesForUser,
  TASK_PRIORITY_BADGES,
  TASK_PRIORITY_OPTIONS,
  TASK_STATUS_BADGES,
  TASK_STATUS_OPTIONS,
} from "../../utils/tasks";
import { ConfirmDialog } from "../../components/common/ConfirmDialog";
import { StateMessage } from "../../components/common/StateMessage";
import { TableSkeleton } from "../../components/common/TableSkeleton";
import { TaskFormModal } from "../../components/forms/TaskFormModal";
import { TaskDetailModal } from "../../components/tasks/TaskDetailModal";
import { TaskReassignModal } from "../../components/tasks/TaskReassignModal";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";

export function TasksPage() {
  const { user, role } = useAuth();
  const toast = useToast();
  const isAdminOrManager = role === "admin" || role === "manager";

  const [projects, setProjects] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [feedback, setFeedback] = useState("");

  const [viewMode, setViewMode] = useState(isAdminOrManager ? "projects" : "my");
  const [searchQuery, setSearchQuery] = useState("");
  const [projectFilter, setProjectFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");

  const [formState, setFormState] = useState({
    isOpen: false,
    mode: "create",
    task: null,
  });
  const [detailTask, setDetailTask] = useState(null);
  const [reassignTarget, setReassignTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const projectMap = useMemo(() => {
    const map = new Map();
    projects.forEach((p) => map.set(p.id, p));
    return map;
  }, [projects]);

  const manageableProjects = useMemo(() => {
    if (role === "admin") return projects;
    if (role === "manager") {
      return projects.filter(
        (p) =>
          p.approval_status === "approved" &&
          (p.manager_id === user?.id || p.backup_manager_id === user?.id)
      );
    }
    return [];
  }, [projects, role, user?.id]);

  const canManageTask = useCallback(
    (task) => {
      if (role === "admin") return true;
      if (role === "manager") {
        const proj = projectMap.get(task.project_id);
        if (!proj || proj.approval_status !== "approved") return false;
        return proj.manager_id === user?.id || proj.backup_manager_id === user?.id;
      }
      return false;
    },
    [role, user?.id, projectMap]
  );

  const canUpdateTaskStatus = useCallback(
    (task) => canManageTask(task) || task.assignee_id === user?.id,
    [canManageTask, user?.id]
  );

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage("");
    try {
      const projRes = await projectService.list({ limit: 100, offset: 0 });
      const projList = projRes.items || [];
      setProjects(projList);

      if (viewMode === "my" || !isAdminOrManager) {
        const myRes = await taskService.listMyTasks({
          status: statusFilter || undefined,
          priority: priorityFilter || undefined,
          limit: 100,
          offset: 0,
        });
        setTasks(myRes.items || []);
      } else if (projectFilter) {
        const projTasksRes = await taskService.listByProject(projectFilter, {
          status: statusFilter || undefined,
          priority: priorityFilter || undefined,
          limit: 100,
          offset: 0,
        });
        setTasks(projTasksRes.items || []);
      } else {
        const responses = await Promise.all(
          projList.map((p) =>
            taskService.listByProject(p.id, {
              status: statusFilter || undefined,
              priority: priorityFilter || undefined,
              limit: 100,
              offset: 0,
            })
          )
        );
        const merged = responses.flatMap((r) => r.items || []);
        merged.sort(
          (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );
        setTasks(merged);
      }
    } catch (error) {
      setErrorMessage(extractApiErrorMessage(error, "Failed to load tasks."));
    } finally {
      setIsLoading(false);
    }
  }, [viewMode, isAdminOrManager, projectFilter, statusFilter, priorityFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((task) => {
      if (projectFilter && task.project_id !== projectFilter) return false;
      if (q && !task.title?.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [tasks, searchQuery, projectFilter]);

  const handleSaved = (savedTask, actionType) => {
    setFormState({ isOpen: false, mode: "create", task: null });
    const msg =
      actionType === "created"
        ? `Task "${savedTask.title}" was created.`
        : `Task "${savedTask.title}" was updated.`;
    setFeedback(msg);
    toast.success(msg);
    loadData();
  };

  const handleInlineStatusChange = async (task, nextStatus) => {
    if (nextStatus === task.status) return;
    setErrorMessage("");
    try {
      const updated = await taskService.updateStatus(task.id, nextStatus);
      setFeedback(
        `Task "${updated.title}" moved to ${formatTaskStatus(updated.status)}.`
      );
      loadData();
    } catch (error) {
      setErrorMessage(extractApiErrorMessage(error, "Failed to update task status."));
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    setErrorMessage("");
    try {
      const deletedTitle = deleteTarget.title;
      await taskService.softDelete(deleteTarget.id);
      setDeleteTarget(null);
      setDetailTask(null);
      setFeedback(`Task "${deletedTitle}" was deleted.`);
      loadData();
    } catch (error) {
      setDeleteTarget(null);
      setErrorMessage(extractApiErrorMessage(error, "Failed to delete task."));
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            {isAdminOrManager ? "Tasks" : "My Tasks"}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {isAdminOrManager
              ? "Manage project tasks, assignments, and workflow progress."
              : "View your assigned tasks and update their workflow status."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {isAdminOrManager && (
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => setViewMode("projects")}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  viewMode === "projects"
                    ? "bg-indigo-50 text-indigo-700"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Project Tasks
              </button>
              <button
                type="button"
                onClick={() => setViewMode("my")}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  viewMode === "my"
                    ? "bg-indigo-50 text-indigo-700"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Assigned to Me
              </button>
            </div>
          )}

          {isAdminOrManager && (
            <Button
              disabled={projects.length === 0}
              onClick={() =>
                setFormState({ isOpen: true, mode: "create", task: null })
              }
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              New Task
            </Button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{feedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback("")}
            className="text-xs font-medium text-emerald-700 hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      <Card>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 lg:max-w-xs">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <label htmlFor="task-search" className="sr-only">
              Search tasks by title
            </label>
            <input
              id="task-search"
              type="search"
              placeholder="Search tasks by title..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="block w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label="Filter by project"
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            >
              <option value="">All projects</option>
              {projects.map((proj) => (
                <option key={proj.id} value={proj.id}>
                  {proj.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by task status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            >
              <option value="">All statuses</option>
              {TASK_STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by task priority"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            >
              <option value="">All priorities</option>
              {TASK_PRIORITY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {isLoading ? (
          <TableSkeleton rows={5} columns={6} />
        ) : errorMessage ? (
          <div className="p-6">
            <StateMessage
              type="error"
              title="Unable to load tasks"
              description={errorMessage}
              action={
                <Button variant="secondary" size="sm" onClick={loadData}>
                  Retry
                </Button>
              }
            />
          </div>
        ) : filteredTasks.length === 0 ? (
          <div className="p-6">
            <StateMessage
              type="empty"
              title="No tasks found"
              description={
                searchQuery || projectFilter || statusFilter || priorityFilter
                  ? "Try adjusting your search or filter criteria."
                  : isAdminOrManager
                  ? "Create a task in one of your projects to get started."
                  : "No tasks are currently assigned to you."
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th scope="col" className="px-6 py-3.5">
                    Task
                  </th>
                  <th scope="col" className="px-6 py-3.5">
                    Project
                  </th>
                  <th scope="col" className="px-6 py-3.5">
                    Assignee
                  </th>
                  <th scope="col" className="px-6 py-3.5">
                    Priority
                  </th>
                  <th scope="col" className="px-6 py-3.5">
                    Status
                  </th>
                  <th scope="col" className="px-6 py-3.5">
                    Due Date
                  </th>
                  <th scope="col" className="px-6 py-3.5 text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredTasks.map((task) => {
                  const projName =
                    projectMap.get(task.project_id)?.name || "Project";
                  const manageable = canManageTask(task);
                  const statusEditable = canUpdateTaskStatus(task);
                  const allowedStatuses = getAllowedStatusesForUser(
                    task.status,
                    manageable
                  );
                  const priorityBadge =
                    TASK_PRIORITY_BADGES[task.priority] ||
                    TASK_PRIORITY_BADGES.medium;
                  const statusBadge =
                    TASK_STATUS_BADGES[task.status] || TASK_STATUS_BADGES.todo;

                  return (
                    <tr key={task.id} className="hover:bg-slate-50/70">
                      <td className="px-6 py-4">
                        <button
                          type="button"
                          onClick={() => setDetailTask(task)}
                          className="text-left font-medium text-slate-900 hover:text-indigo-600"
                        >
                          {task.title}
                        </button>
                      </td>
                      <td className="px-6 py-4 text-slate-600">{projName}</td>
                      <td className="px-6 py-4 text-slate-600">
                        {task.assignee?.full_name || "Unassigned"}
                      </td>
                      <td className="px-6 py-4">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${priorityBadge}`}
                        >
                          {formatTaskPriority(task.priority)}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        {statusEditable ? (
                          <select
                            aria-label={`Status for ${task.title}`}
                            value={task.status}
                            onChange={(e) =>
                              handleInlineStatusChange(task, e.target.value)
                            }
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                          >
                            {allowedStatuses.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${statusBadge}`}
                          >
                            {formatTaskStatus(task.status)}
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4 text-slate-500">
                        {formatDisplayDate(task.due_date)}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setDetailTask(task)}
                            aria-label={`View ${task.title}`}
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </Button>
                          {manageable && (
                            <>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setReassignTarget(task)}
                                aria-label={`Reassign ${task.title}`}
                                title="Reassign task"
                              >
                                <ArrowRightLeft className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  setFormState({
                                    isOpen: true,
                                    mode: "edit",
                                    task,
                                  })
                                }
                                aria-label={`Edit ${task.title}`}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                                onClick={() => setDeleteTarget(task)}
                                aria-label={`Delete ${task.title}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {isAdminOrManager && (
        <>
          <TaskFormModal
            isOpen={formState.isOpen}
            mode={formState.mode}
            task={formState.task}
            projects={manageableProjects}
            onClose={() =>
              setFormState({ isOpen: false, mode: "create", task: null })
            }
            onSaved={handleSaved}
          />

          <TaskReassignModal
            isOpen={Boolean(reassignTarget)}
            task={reassignTarget}
            onClose={() => setReassignTarget(null)}
            onReassigned={(updated) => {
              setReassignTarget(null);
              if (detailTask?.id === updated.id) {
                setDetailTask(updated);
              }
              toast.success(`Task "${updated.title}" reassigned.`);
              setFeedback(`Task "${updated.title}" was reassigned.`);
              loadData();
            }}
          />

          <ConfirmDialog
            isOpen={Boolean(deleteTarget)}
            title="Soft-delete task?"
            message={`Are you sure you want to remove "${deleteTarget?.title}"? The task will be soft-deleted while preserving audit history.`}
            confirmLabel="Delete task"
            confirmVariant="danger"
            isLoading={isDeleting}
            onConfirm={handleConfirmDelete}
            onCancel={() => setDeleteTarget(null)}
          />
        </>
      )}

      <TaskDetailModal
        isOpen={Boolean(detailTask)}
        task={detailTask}
        projectName={detailTask ? projectMap.get(detailTask.project_id)?.name : ""}
        canManage={detailTask ? canManageTask(detailTask) : false}
        canUpdateStatus={detailTask ? canUpdateTaskStatus(detailTask) : false}
        isManagerOrAdmin={detailTask ? canManageTask(detailTask) : false}
        onClose={() => setDetailTask(null)}
        onStatusUpdated={(updated) => {
          setDetailTask(updated);
          setFeedback(
            `Task "${updated.title}" moved to ${formatTaskStatus(updated.status)}.`
          );
          loadData();
        }}
        onEdit={(taskToEdit) => {
          setDetailTask(null);
          setFormState({ isOpen: true, mode: "edit", task: taskToEdit });
        }}
        onReassign={(taskToReassign) => {
          setDetailTask(null);
          setReassignTarget(taskToReassign);
        }}
        onDelete={(taskToDelete) => {
          setDetailTask(null);
          setDeleteTarget(taskToDelete);
        }}
      />
    </div>
  );
}
