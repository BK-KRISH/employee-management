import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowRightLeft,
  Calendar,
  CheckCircle2,
  History,
  ShieldAlert,
  UserCheck,
  XCircle,
} from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { useToast } from "../../hooks/useToast";
import { leaveService } from "../../services/leaveService";
import { extractApiErrorMessage } from "../../utils/errors";
import {
  formatLeaveStatus,
  formatTimestamp,
  LEAVE_STATUS_BADGES,
} from "../../utils/leaves";
import { formatDisplayDate } from "../../utils/projects";
import { formatTaskPriority, formatTaskStatus } from "../../utils/tasks";
import { TaskReassignModal } from "../tasks/TaskReassignModal";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";

export function LeaveDetailModal({ isOpen, leave, onClose, onUpdated }) {
  const { user, role } = useAuth();
  const toast = useToast();

  const [history, setHistory] = useState([]);
  const [coverageTasks, setCoverageTasks] = useState([]);
  const [isLoadingExtras, setIsLoadingExtras] = useState(false);

  const [reviewComment, setReviewComment] = useState("");
  const [overrideComment, setOverrideComment] = useState("");
  const [overrideStatus, setOverrideStatus] = useState("rejected");
  const [actionError, setActionError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [reassignTask, setReassignTask] = useState(null);

  const isOwner = Boolean(leave && user && leave.employee_id === user.id);
  const canReview =
    Boolean(leave) &&
    leave.status === "pending" &&
    (role === "admin" || (role === "manager" && !isOwner));
  const canViewCoverage =
    Boolean(leave) && (role === "admin" || (role === "manager" && !isOwner));
  const canOverride =
    Boolean(leave) &&
    role === "admin" &&
    (leave.status === "approved" || leave.status === "rejected");
  const canCancel =
    Boolean(leave) &&
    isOwner &&
    (leave.status === "pending" || leave.status === "approved");

  const loadExtras = useCallback(async () => {
    if (!isOpen || !leave?.id) return;
    setIsLoadingExtras(true);
    try {
      const requests = [leaveService.getHistory(leave.id).catch(() => [])];
      if (canViewCoverage) {
        requests.push(leaveService.getCoverageTasks(leave.id).catch(() => []));
      }
      const [histData, covData] = await Promise.all(requests);
      setHistory(histData || []);
      if (canViewCoverage) {
        setCoverageTasks(covData || []);
      } else {
        setCoverageTasks([]);
      }
    } finally {
      setIsLoadingExtras(false);
    }
  }, [isOpen, leave?.id, canViewCoverage]);

  useEffect(() => {
    if (!isOpen || !leave) return;
    setReviewComment("");
    setOverrideComment("");
    setOverrideStatus(leave.status === "approved" ? "rejected" : "approved");
    setActionError("");
    loadExtras();
  }, [isOpen, leave, loadExtras]);

  if (!leave) return null;

  const badgeStyle =
    LEAVE_STATUS_BADGES[leave.status] || LEAVE_STATUS_BADGES.pending;

  const handleReview = async (decision) => {
    setActionError("");
    setIsSubmitting(true);
    try {
      const updated =
        decision === "approved"
          ? await leaveService.approve(leave.id, reviewComment.trim() || null)
          : await leaveService.reject(leave.id, reviewComment.trim() || null);
      toast.success(
        decision === "approved"
          ? "Leave request approved."
          : "Leave request rejected."
      );
      onUpdated(updated);
    } catch (error) {
      setActionError(
        extractApiErrorMessage(error, "Failed to submit leave review.")
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOverride = async (event) => {
    event.preventDefault();
    if (overrideComment.trim().length < 3) {
      setActionError("Override reason must be at least 3 characters.");
      return;
    }
    setActionError("");
    setIsSubmitting(true);
    try {
      const updated = await leaveService.override(leave.id, {
        status: overrideStatus,
        review_comment: overrideComment.trim(),
      });
      toast.success(`Leave decision overridden to ${overrideStatus}.`);
      onUpdated(updated);
    } catch (error) {
      setActionError(
        extractApiErrorMessage(error, "Failed to override leave decision.")
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCancelLeave = async () => {
    setActionError("");
    setIsSubmitting(true);
    try {
      const updated = await leaveService.cancel(leave.id);
      toast.info("Leave request cancelled.");
      onUpdated(updated);
    } catch (error) {
      setActionError(
        extractApiErrorMessage(error, "Failed to cancel leave request.")
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title="Leave Request Details"
        subtitle={
          leave.employee?.full_name
            ? `Employee: ${leave.employee.full_name}`
            : undefined
        }
        maxWidth="max-w-2xl"
      >
        <div className="space-y-5">
          {actionError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{actionError}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${badgeStyle}`}
            >
              {formatLeaveStatus(leave.status)}
            </span>
            <span className="flex items-center gap-1.5 text-xs text-slate-500">
              <Calendar className="h-3.5 w-3.5 text-slate-400" />
              {formatDisplayDate(leave.start_date)} —{" "}
              {formatDisplayDate(leave.end_date)}
            </span>
          </div>

          <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3.5 text-sm text-slate-700">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
              Reason
            </p>
            <p className="mt-1">{leave.reason}</p>
          </div>

          <div className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                Employee
              </p>
              <p className="mt-1 flex items-center gap-1.5 font-medium text-slate-800">
                <UserCheck className="h-3.5 w-3.5 text-slate-400" />
                {leave.employee?.full_name || leave.employee_id}
              </p>
              {leave.employee?.email && (
                <p className="text-xs text-slate-500">{leave.employee.email}</p>
              )}
            </div>

            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                Latest Reviewer
              </p>
              <p className="mt-1 text-slate-800">
                {leave.reviewer?.full_name || "Pending Review"}
              </p>
              {leave.reviewed_at && (
                <p className="text-xs text-slate-500">
                  {formatTimestamp(leave.reviewed_at)}
                </p>
              )}
            </div>
          </div>

          {leave.review_comment && (
            <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-700">
              <strong>Review comment:</strong> {leave.review_comment}
            </div>
          )}

          {canViewCoverage && (
            <div className="border-t border-slate-100 pt-4">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Tasks Requiring Leave Coverage
                </p>
                <span className="text-xs text-slate-400">
                  Manual reassignment only
                </span>
              </div>
              {isLoadingExtras ? (
                <p className="text-xs text-slate-400">
                  Checking overlapping tasks...
                </p>
              ) : coverageTasks.length === 0 ? (
                <p className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs text-slate-500">
                  No active overlapping tasks assigned during this leave period.
                </p>
              ) : (
                <div className="space-y-2">
                  {coverageTasks.map((task) => (
                    <div
                      key={task.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">
                          {task.title}
                        </p>
                        <p className="text-slate-500">
                          {task.project_name || "Project"} ·{" "}
                          {formatTaskStatus(task.status)} ·{" "}
                          {formatTaskPriority(task.priority)} · Due{" "}
                          {formatDisplayDate(task.due_date)}
                        </p>
                      </div>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setReassignTask(task)}
                      >
                        <ArrowRightLeft className="h-3.5 w-3.5" />
                        Reassign Task
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {canReview && (
            <div className="space-y-3 border-t border-slate-100 pt-4">
              <label
                htmlFor="leave-review-comment"
                className="block text-xs font-medium uppercase tracking-wider text-slate-500"
              >
                Review Comment (optional)
              </label>
              <textarea
                id="leave-review-comment"
                rows={2}
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder="Add approval notes or rejection reason..."
                className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  variant="danger"
                  size="sm"
                  disabled={isSubmitting}
                  onClick={() => handleReview("rejected")}
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Reject
                </Button>
                <Button
                  size="sm"
                  isLoading={isSubmitting}
                  onClick={() => handleReview("approved")}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Approve
                </Button>
              </div>
            </div>
          )}

          {canOverride && (
            <form
              onSubmit={handleOverride}
              className="space-y-3 rounded-lg border border-amber-200 bg-amber-50/60 p-3.5"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
                <ShieldAlert className="h-4 w-4 text-amber-600" />
                Admin Decision Override (preserves prior review history)
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <select
                  aria-label="Override target status"
                  value={overrideStatus}
                  onChange={(e) => setOverrideStatus(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  {leave.status !== "approved" && (
                    <option value="approved">Override to Approved</option>
                  )}
                  {leave.status !== "rejected" && (
                    <option value="rejected">Override to Rejected</option>
                  )}
                </select>
                <input
                  type="text"
                  value={overrideComment}
                  onChange={(e) => setOverrideComment(e.target.value)}
                  placeholder="Mandatory override reason..."
                  className="sm:col-span-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  required
                />
              </div>
              <div className="flex justify-end">
                <Button type="submit" size="sm" isLoading={isSubmitting}>
                  Confirm Override
                </Button>
              </div>
            </form>
          )}

          <div className="border-t border-slate-100 pt-4">
            <p className="mb-2 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-slate-500">
              <History className="h-3.5 w-3.5 text-slate-400" />
              Leave Activity History
            </p>
            {history.length === 0 ? (
              <p className="text-xs text-slate-400">No history recorded.</p>
            ) : (
              <ul className="max-h-36 space-y-1.5 overflow-y-auto text-xs">
                {history.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-100 bg-slate-50 px-2.5 py-1.5"
                  >
                    <div>
                      <span className="font-semibold text-slate-800">
                        {entry.action}
                      </span>
                      <span className="ml-1.5 text-slate-500">
                        by {entry.actor?.full_name || "System"}
                      </span>
                      {entry.details?.review_comment && (
                        <span className="ml-1.5 text-slate-600">
                          — “{entry.details.review_comment}”
                        </span>
                      )}
                    </div>
                    <span className="text-slate-400">
                      {formatTimestamp(entry.created_at)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-slate-100 pt-3">
            {canCancel ? (
              <Button
                variant="danger"
                size="sm"
                isLoading={isSubmitting}
                onClick={handleCancelLeave}
              >
                Cancel Leave Request
              </Button>
            ) : (
              <div />
            )}
            <Button variant="ghost" size="sm" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      </Modal>

      <TaskReassignModal
        isOpen={Boolean(reassignTask)}
        task={reassignTask}
        onClose={() => setReassignTask(null)}
        onReassigned={(updated) => {
          setReassignTask(null);
          toast.success(`Task "${updated.title}" reassigned.`);
          loadExtras();
        }}
      />
    </>
  );
}
