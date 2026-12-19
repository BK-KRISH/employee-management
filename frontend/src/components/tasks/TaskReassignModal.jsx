import { useEffect, useMemo, useState } from "react";
import { AlertCircle, ArrowRightLeft, UserCheck } from "lucide-react";
import { projectService } from "../../services/projectService";
import { taskService } from "../../services/taskService";
import { extractApiErrorMessage } from "../../utils/errors";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";

export function TaskReassignModal({ isOpen, task, onClose, onReassigned }) {
  const [members, setMembers] = useState([]);
  const [isLoadingMembers, setIsLoadingMembers] = useState(false);
  const [newAssigneeId, setNewAssigneeId] = useState("");
  const [reason, setReason] = useState("");
  const [confirmStep, setConfirmStep] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen || !task?.project_id) return;
    setNewAssigneeId("");
    setReason("");
    setConfirmStep(false);
    setErrorMsg("");
    setIsLoadingMembers(true);

    projectService
      .listMembers(task.project_id)
      .then((data) => setMembers(data || []))
      .catch((err) => {
        setMembers([]);
        setErrorMsg(
          extractApiErrorMessage(err, "Failed to load project members.")
        );
      })
      .finally(() => setIsLoadingMembers(false));
  }, [isOpen, task?.project_id]);

  const eligibleEmployees = useMemo(() => {
    return members.filter(
      (m) =>
        m.user &&
        m.user.role === "employee" &&
        m.user.is_active !== false &&
        m.user_id !== task?.assignee_id
    );
  }, [members, task?.assignee_id]);

  const selectedMember = useMemo(
    () => eligibleEmployees.find((m) => m.user_id === newAssigneeId),
    [eligibleEmployees, newAssigneeId]
  );

  if (!task) return null;

  const handleRequestConfirm = (event) => {
    event.preventDefault();
    setErrorMsg("");
    if (!newAssigneeId) {
      setErrorMsg("Please select a new eligible employee assignee.");
      return;
    }
    setConfirmStep(true);
  };

  const handleConfirmReassign = async () => {
    setErrorMsg("");
    setIsSubmitting(true);
    try {
      const updated = await taskService.reassign(task.id, newAssigneeId, reason);
      onReassigned(updated);
    } catch (error) {
      setConfirmStep(false);
      setErrorMsg(extractApiErrorMessage(error, "Failed to reassign task."));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Reassign Task"
      subtitle={task.title}
    >
      <div className="space-y-4">
        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Current Assignee
          </p>
          <p className="mt-1 flex items-center gap-1.5 font-medium text-slate-800">
            <UserCheck className="h-4 w-4 text-slate-400" />
            {task.assignee?.full_name || "Unassigned"}
          </p>
        </div>

        {!confirmStep ? (
          <form onSubmit={handleRequestConfirm} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="reassign-assignee"
                className="block text-sm font-medium text-slate-700"
              >
                New Assignee (Active Project Employees)
              </label>
              <select
                id="reassign-assignee"
                value={newAssigneeId}
                onChange={(e) => setNewAssigneeId(e.target.value)}
                disabled={isLoadingMembers}
                className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              >
                <option value="">
                  {isLoadingMembers
                    ? "Loading project members..."
                    : eligibleEmployees.length === 0
                    ? "No other eligible project employees"
                    : "Select an employee"}
                </option>
                {eligibleEmployees.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.user.full_name} ({m.user.email})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="reassign-reason"
                className="block text-sm font-medium text-slate-700"
              >
                Reason (optional)
              </label>
              <textarea
                id="reassign-reason"
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Leave coverage, workload balancing..."
                className="block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <Button variant="secondary" onClick={onClose}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isLoadingMembers || eligibleEmployees.length === 0}
              >
                <ArrowRightLeft className="h-4 w-4" />
                Review Reassignment
              </Button>
            </div>
          </form>
        ) : (
          <div className="space-y-4">
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900">
              <p className="font-semibold">Confirm Task Reassignment</p>
              <p className="mt-1 text-xs">
                Reassign <strong>{task.title}</strong> from{" "}
                <strong>{task.assignee?.full_name || "Unassigned"}</strong> to{" "}
                <strong>{selectedMember?.user?.full_name}</strong>? Task status
                and due date will be preserved.
              </p>
              {reason.trim() && (
                <p className="mt-1.5 text-xs">Reason: {reason.trim()}</p>
              )}
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <Button
                variant="secondary"
                onClick={() => setConfirmStep(false)}
                disabled={isSubmitting}
              >
                Back
              </Button>
              <Button
                onClick={handleConfirmReassign}
                isLoading={isSubmitting}
              >
                Confirm Reassignment
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
