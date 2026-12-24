import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarPlus, Eye, RefreshCw } from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { useToast } from "../../hooks/useToast";
import { employeeService } from "../../services/employeeService";
import { leaveService } from "../../services/leaveService";
import { extractApiErrorMessage } from "../../utils/errors";
import {
  formatLeaveStatus,
  LEAVE_STATUS_BADGES,
  LEAVE_STATUS_OPTIONS,
} from "../../utils/leaves";
import { formatDisplayDate } from "../../utils/projects";
import { ConfirmDialog } from "../../components/common/ConfirmDialog";
import { StateMessage } from "../../components/common/StateMessage";
import { TableSkeleton } from "../../components/common/TableSkeleton";
import { LeaveDetailModal } from "../../components/leaves/LeaveDetailModal";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";

export function LeavesPage({ initialScope = null }) {
  const { user, role } = useAuth();
  const toast = useToast();

  const defaultScope =
    initialScope || (role === "admin" ? "all" : role === "manager" ? "team" : "my");
  const [scope, setScope] = useState(defaultScope);

  useEffect(() => {
    setScope(defaultScope);
  }, [defaultScope]);
  const [statusFilter, setStatusFilter] = useState("");
  const [employeeFilter, setEmployeeFilter] = useState("");
  const [employees, setEmployees] = useState([]);

  const [leaves, setLeaves] = useState([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  const [selectedLeave, setSelectedLeave] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [isCancelling, setIsCancelling] = useState(false);

  useEffect(() => {
    if (role !== "admin") return;
    employeeService
      .list({ limit: 100 })
      .then((res) => setEmployees(res.items || []))
      .catch(() => setEmployees([]));
  }, [role]);

  const loadLeaves = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage("");
    try {
      let data;
      if (scope === "all" && role === "admin") {
        data = await leaveService.listAll({
          status: statusFilter || undefined,
          employee_id: employeeFilter || undefined,
          limit: 50,
          offset: 0,
        });
      } else if (scope === "team" && (role === "manager" || role === "admin")) {
        data = await leaveService.listTeam({
          status: statusFilter || undefined,
          limit: 50,
          offset: 0,
        });
      } else {
        data = await leaveService.listMy({
          status: statusFilter || undefined,
          limit: 50,
          offset: 0,
        });
      }
      setLeaves(data.items || []);
      setTotal(data.total ?? 0);
    } catch (error) {
      setErrorMessage(
        extractApiErrorMessage(error, "Failed to load leave requests.")
      );
    } finally {
      setIsLoading(false);
    }
  }, [scope, role, statusFilter, employeeFilter]);

  useEffect(() => {
    loadLeaves();
  }, [loadLeaves]);

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setIsCancelling(true);
    try {
      await leaveService.cancel(cancelTarget.id);
      toast.info("Leave request cancelled.");
      setCancelTarget(null);
      await loadLeaves();
    } catch (error) {
      toast.error(
        extractApiErrorMessage(error, "Failed to cancel leave request.")
      );
      setCancelTarget(null);
    } finally {
      setIsCancelling(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            {role === "admin"
              ? "Leave Management"
              : role === "manager" && scope === "team"
              ? "Leave Requests"
              : "My Leave Requests"}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {role === "admin"
              ? "Monitor company leave requests, override decisions, and review task coverage."
              : role === "manager"
              ? "Review reporting-team leave requests and manage task coverage."
              : "Track your submitted leave requests and approval statuses."}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={loadLeaves} disabled={isLoading}>
            <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Link to="/leaves/apply">
            <Button>
              <CalendarPlus className="h-4 w-4" />
              Apply Leave
            </Button>
          </Link>
        </div>
      </div>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
          <div className="flex flex-wrap items-center gap-2">
            {role === "manager" && (
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                <button
                  type="button"
                  onClick={() => setScope("team")}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                    scope === "team"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Team Requests
                </button>
                <button
                  type="button"
                  onClick={() => setScope("my")}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                    scope === "my"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  My Requests
                </button>
              </div>
            )}

            <select
              aria-label="Filter by leave status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            >
              <option value="">All statuses</option>
              {LEAVE_STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            {role === "admin" && (
              <select
                aria-label="Filter by employee"
                value={employeeFilter}
                onChange={(e) => setEmployeeFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              >
                <option value="">All employees</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.full_name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <span className="text-xs font-medium text-slate-500">
            {total} total request{total === 1 ? "" : "s"}
          </span>
        </div>

        {errorMessage ? (
          <div className="p-6">
            <StateMessage
              type="error"
              title="Unable to load leave requests"
              description={errorMessage}
              action={
                <Button variant="secondary" size="sm" onClick={loadLeaves}>
                  Retry
                </Button>
              }
            />
          </div>
        ) : isLoading ? (
          <div className="p-4">
            <TableSkeleton rows={5} columns={5} />
          </div>
        ) : leaves.length === 0 ? (
          <div className="p-6">
            <StateMessage
              type="empty"
              title="No leave requests found"
              description="No leave requests match the selected filters."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-6 py-3">Employee</th>
                  <th className="px-6 py-3">Dates</th>
                  <th className="px-6 py-3">Reason</th>
                  <th className="px-6 py-3">Status</th>
                  <th className="px-6 py-3">Reviewer</th>
                  <th className="px-6 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {leaves.map((leave) => {
                  const badgeStyle =
                    LEAVE_STATUS_BADGES[leave.status] ||
                    LEAVE_STATUS_BADGES.pending;
                  const canCancelRow =
                    leave.employee_id === user?.id &&
                    (leave.status === "pending" || leave.status === "approved");

                  return (
                    <tr key={leave.id} className="hover:bg-slate-50/70">
                      <td className="px-6 py-4">
                        <p className="font-medium text-slate-900">
                          {leave.employee?.full_name || "Employee"}
                        </p>
                        {leave.employee?.email && (
                          <p className="text-xs text-slate-500">
                            {leave.employee.email}
                          </p>
                        )}
                      </td>
                      <td className="px-6 py-4 text-xs text-slate-700">
                        {formatDisplayDate(leave.start_date)} —{" "}
                        {formatDisplayDate(leave.end_date)}
                      </td>
                      <td className="max-w-xs truncate px-6 py-4 text-slate-600">
                        {leave.reason}
                      </td>
                      <td className="px-6 py-4">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${badgeStyle}`}
                        >
                          {formatLeaveStatus(leave.status)}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-xs text-slate-600">
                        {leave.reviewer?.full_name || "—"}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setSelectedLeave(leave)}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Details
                          </Button>
                          {canCancelRow && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                              onClick={() => setCancelTarget(leave)}
                            >
                              Cancel
                            </Button>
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

      <LeaveDetailModal
        isOpen={Boolean(selectedLeave)}
        leave={selectedLeave}
        onClose={() => setSelectedLeave(null)}
        onUpdated={(updated) => {
          setSelectedLeave(updated);
          loadLeaves();
        }}
      />

      <ConfirmDialog
        isOpen={Boolean(cancelTarget)}
        title="Cancel leave request?"
        message="Are you sure you want to cancel this leave request? This action will be recorded in the activity log."
        confirmLabel="Cancel Leave"
        confirmVariant="danger"
        isLoading={isCancelling}
        onConfirm={handleConfirmCancel}
        onCancel={() => setCancelTarget(null)}
      />
    </div>
  );
}
