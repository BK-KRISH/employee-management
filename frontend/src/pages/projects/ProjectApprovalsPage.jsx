import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  History,
  RefreshCw,
  UserCheck,
  XCircle,
} from "lucide-react";
import { projectService } from "../../services/projectService";
import { extractApiErrorMessage } from "../../utils/errors";
import {
  formatDisplayDate,
  formatProjectPriority,
  PROJECT_PRIORITY_BADGES,
} from "../../utils/projects";
import { formatTimestamp } from "../../utils/leaves";
import { useToast } from "../../hooks/useToast";
import { ConfirmDialog } from "../../components/common/ConfirmDialog";
import { StateMessage } from "../../components/common/StateMessage";
import { TableSkeleton } from "../../components/common/TableSkeleton";
import { Button } from "../../components/ui/Button";
import { Card, CardBody } from "../../components/ui/Card";
import { Modal } from "../../components/ui/Modal";

export function ProjectApprovalsPage() {
  const { showToast } = useToast();
  const [proposals, setProposals] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  const [approveTarget, setApproveTarget] = useState(null);
  const [isApproving, setIsApproving] = useState(false);

  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [rejectError, setRejectError] = useState("");
  const [isRejecting, setIsRejecting] = useState(false);

  const [historyTarget, setHistoryTarget] = useState(null);
  const [historyItems, setHistoryItems] = useState([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  const loadPending = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage("");
    try {
      const data = await projectService.listPending({ limit: 100, offset: 0 });
      setProposals(data.items || []);
    } catch (error) {
      setErrorMessage(
        extractApiErrorMessage(error, "Failed to load pending project proposals.")
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPending();
  }, [loadPending]);

  const handleConfirmApprove = async () => {
    if (!approveTarget) return;
    setIsApproving(true);
    try {
      await projectService.approve(approveTarget.id);
      showToast(`Approved "${approveTarget.name}".`, "success");
      setApproveTarget(null);
      await loadPending();
    } catch (error) {
      showToast(
        extractApiErrorMessage(error, "Failed to approve project proposal."),
        "error"
      );
    } finally {
      setIsApproving(false);
    }
  };

  const handleConfirmReject = async (event) => {
    event.preventDefault();
    if (!rejectTarget) return;
    if (rejectionReason.trim().length < 3) {
      setRejectError("Please provide a rejection reason (at least 3 characters).");
      return;
    }
    setRejectError("");
    setIsRejecting(true);
    try {
      await projectService.reject(rejectTarget.id, rejectionReason.trim());
      showToast(`Rejected "${rejectTarget.name}".`, "info");
      setRejectTarget(null);
      setRejectionReason("");
      await loadPending();
    } catch (error) {
      setRejectError(
        extractApiErrorMessage(error, "Failed to reject project proposal.")
      );
    } finally {
      setIsRejecting(false);
    }
  };

  const openHistory = async (proj) => {
    setHistoryTarget(proj);
    setHistoryItems([]);
    setIsLoadingHistory(true);
    try {
      const data = await projectService.getApprovals(proj.id);
      setHistoryItems(data || []);
    } catch {
      setHistoryItems([]);
    } finally {
      setIsLoadingHistory(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Project Approvals
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Review Manager-submitted project proposals before they become active.
          </p>
        </div>
        <Button variant="secondary" onClick={loadPending} disabled={isLoading}>
          <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {errorMessage ? (
        <StateMessage
          type="error"
          title="Unable to load proposals"
          description={errorMessage}
          action={
            <Button variant="secondary" size="sm" onClick={loadPending}>
              Retry
            </Button>
          }
        />
      ) : isLoading ? (
        <TableSkeleton rows={4} columns={4} />
      ) : proposals.length === 0 ? (
        <StateMessage
          type="empty"
          title="No pending project proposals"
          description="All submitted project proposals have been reviewed."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {proposals.map((proj) => (
            <Card key={proj.id}>
              <CardBody className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <Link
                      to={`/projects/${proj.id}`}
                      className="text-base font-semibold text-slate-900 hover:text-indigo-600"
                    >
                      {proj.name}
                    </Link>
                    <p className="mt-1 text-sm text-slate-600">
                      {proj.description || "No description provided."}
                    </p>
                  </div>
                  <span
                    className={`inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                      PROJECT_PRIORITY_BADGES[proj.priority] ||
                      PROJECT_PRIORITY_BADGES.medium
                    }`}
                  >
                    {formatProjectPriority(proj.priority)}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2 text-xs text-slate-600 sm:grid-cols-2">
                  <p className="flex items-center gap-1.5">
                    <UserCheck className="h-3.5 w-3.5 text-slate-400" />
                    Primary: {proj.manager?.full_name || "—"}
                  </p>
                  <p className="flex items-center gap-1.5">
                    <UserCheck className="h-3.5 w-3.5 text-slate-400" />
                    Backup: {proj.backup_manager?.full_name || "—"}
                  </p>
                  <p className="flex items-center gap-1.5 sm:col-span-2">
                    <Calendar className="h-3.5 w-3.5 text-slate-400" />
                    {formatDisplayDate(proj.start_date)} —{" "}
                    {formatDisplayDate(proj.end_date)}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => openHistory(proj)}
                  >
                    <History className="h-3.5 w-3.5" />
                    History
                  </Button>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => {
                        setRejectTarget(proj);
                        setRejectionReason("");
                        setRejectError("");
                      }}
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Reject
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => setApproveTarget(proj)}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Approve
                    </Button>
                  </div>
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(approveTarget)}
        title="Approve project proposal?"
        message={`Approve "${approveTarget?.name}" so the Primary and Backup Managers can manage team members and tasks?`}
        confirmLabel="Approve proposal"
        isLoading={isApproving}
        onConfirm={handleConfirmApprove}
        onCancel={() => setApproveTarget(null)}
      />

      <Modal
        isOpen={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title="Reject Project Proposal"
        subtitle={`Provide a reason for rejecting "${rejectTarget?.name}"`}
      >
        <form onSubmit={handleConfirmReject} className="space-y-4">
          {rejectError && (
            <p className="text-sm text-rose-600" role="alert">
              {rejectError}
            </p>
          )}
          <div className="space-y-1.5">
            <label
              htmlFor="approval-reject-reason"
              className="block text-sm font-medium text-slate-700"
            >
              Rejection reason
            </label>
            <textarea
              id="approval-reject-reason"
              rows={3}
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="Explain why this proposal cannot be approved..."
              className="block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              required
            />
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <Button
              variant="secondary"
              onClick={() => setRejectTarget(null)}
              disabled={isRejecting}
            >
              Cancel
            </Button>
            <Button type="submit" variant="danger" isLoading={isRejecting}>
              Confirm Rejection
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(historyTarget)}
        onClose={() => setHistoryTarget(null)}
        title="Approval History"
        subtitle={historyTarget?.name}
      >
        {isLoadingHistory ? (
          <p className="py-6 text-center text-sm text-slate-500">
            Loading approval history...
          </p>
        ) : historyItems.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">
            No approval events recorded yet.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {historyItems.map((entry) => (
              <li key={entry.id} className="py-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900">
                    {entry.action}
                  </span>
                  <span className="text-xs text-slate-400">
                    {formatTimestamp(entry.created_at)}
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  Actor: {entry.actor?.full_name || "System"}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Modal>
    </div>
  );
}
