import { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowRightLeft,
  Calendar,
  FolderKanban,
  History,
  Pencil,
  Trash2,
  UserCheck,
} from "lucide-react";
import { taskService } from "../../services/taskService";
import { extractApiErrorMessage } from "../../utils/errors";
import { formatTimestamp } from "../../utils/leaves";
import { formatDisplayDate } from "../../utils/projects";
import {
  formatTaskPriority,
  formatTaskStatus,
  getAllowedStatusesForUser,
  TASK_PRIORITY_BADGES,
  TASK_STATUS_BADGES,
} from "../../utils/tasks";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";

export function TaskDetailModal({
  isOpen,
  task,
  projectName,
  canManage,
  canUpdateStatus,
  isManagerOrAdmin,
  onClose,
  onStatusUpdated,
  onEdit,
  onDelete,
  onReassign,
}) {
  const [isUpdating, setIsUpdating] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [assignments, setAssignments] = useState([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  useEffect(() => {
    if (!isOpen || !task?.id) return;
    setIsLoadingHistory(true);
    taskService
      .getAssignments(task.id)
      .then((data) => setAssignments(data || []))
      .catch(() => setAssignments([]))
      .finally(() => setIsLoadingHistory(false));
  }, [isOpen, task?.id, task?.assignee_id]);

  if (!task) return null;

  const statusBadge = TASK_STATUS_BADGES[task.status] || TASK_STATUS_BADGES.todo;
  const priorityBadge =
    TASK_PRIORITY_BADGES[task.priority] || TASK_PRIORITY_BADGES.medium;
  const allowedStatuses = getAllowedStatusesForUser(task.status, isManagerOrAdmin);

  const handleStatusChange = async (event) => {
    const nextStatus = event.target.value;
    if (nextStatus === task.status) return;
    setErrorMsg("");
    setIsUpdating(true);
    try {
      const updated = await taskService.updateStatus(task.id, nextStatus);
      onStatusUpdated(updated);
    } catch (error) {
      setErrorMsg(extractApiErrorMessage(error, "Failed to update task status."));
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={task.title}
      subtitle={projectName ? `Project: ${projectName}` : undefined}
      maxWidth="max-w-xl"
    >
      <div className="space-y-5">
        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${statusBadge}`}
          >
            {formatTaskStatus(task.status)}
          </span>
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${priorityBadge}`}
          >
            {formatTaskPriority(task.priority)} Priority
          </span>
        </div>

        <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-4 text-sm text-slate-700">
          {task.description || "No description provided for this task."}
        </div>

        <div className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
              Project
            </p>
            <p className="mt-1 flex items-center gap-1.5 text-slate-800">
              <FolderKanban className="h-3.5 w-3.5 text-slate-400" />
              {projectName || task.project_id}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
              Assignee
            </p>
            <p className="mt-1 flex items-center gap-1.5 text-slate-800">
              <UserCheck className="h-3.5 w-3.5 text-slate-400" />
              {task.assignee?.full_name || "Unassigned"}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
              Due Date
            </p>
            <p className="mt-1 flex items-center gap-1.5 text-slate-800">
              <Calendar className="h-3.5 w-3.5 text-slate-400" />
              {formatDisplayDate(task.due_date)}
            </p>
          </div>
        </div>

        {canUpdateStatus && (
          <div className="border-t border-slate-100 pt-4">
            <label
              htmlFor="detail-task-status"
              className="block text-xs font-medium uppercase tracking-wider text-slate-500"
            >
              Update workflow status
            </label>
            <select
              id="detail-task-status"
              value={task.status}
              disabled={isUpdating}
              onChange={handleStatusChange}
              className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100 disabled:bg-slate-50"
            >
              {allowedStatuses.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="border-t border-slate-100 pt-4">
          <p className="mb-2 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-slate-500">
            <History className="h-3.5 w-3.5 text-slate-400" />
            Assignment History
          </p>
          {isLoadingHistory ? (
            <p className="text-xs text-slate-400">Loading assignment history...</p>
          ) : assignments.length === 0 ? (
            <p className="text-xs text-slate-400">
              No assignment history recorded yet.
            </p>
          ) : (
            <ul className="max-h-40 space-y-2 overflow-y-auto pr-1 text-xs">
              {assignments.map((entry) => (
                <li
                  key={entry.id}
                  className="rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800">
                      {entry.action === "TASK_REASSIGNED"
                        ? "Reassigned"
                        : "Initial Assignment"}
                    </span>
                    <span className="text-slate-400">
                      {formatTimestamp(entry.created_at)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-slate-600">
                    Actor: {entry.actor?.full_name || "System"}
                    {entry.details?.previous_assignee_id && (
                      <span>
                        {" "}
                        · Previous: {entry.details.previous_assignee_id}
                      </span>
                    )}
                    {(entry.details?.new_assignee_id ||
                      entry.details?.assignee_id) && (
                      <span>
                        {" "}
                        · New:{" "}
                        {entry.details.new_assignee_id ||
                          entry.details.assignee_id}
                      </span>
                    )}
                  </p>
                  {entry.details?.reason && (
                    <p className="mt-0.5 text-slate-500">
                      Reason: {entry.details.reason}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          {canManage ? (
            <div className="flex flex-wrap items-center gap-2">
              {onReassign && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onReassign(task)}
                >
                  <ArrowRightLeft className="h-3.5 w-3.5" />
                  Reassign
                </Button>
              )}
              <Button variant="secondary" size="sm" onClick={() => onEdit(task)}>
                <Pencil className="h-3.5 w-3.5" />
                Edit
              </Button>
              <Button variant="danger" size="sm" onClick={() => onDelete(task)}>
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </Button>
            </div>
          ) : (
            <div />
          )}

          <Button variant="ghost" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Modal>
  );
}
