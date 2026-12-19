import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Loader2,
  RefreshCw,
  Search,
} from "lucide-react";
import { activityLogService } from "../../services/activityLogService";
import { extractApiErrorMessage } from "../../utils/errors";
import { StateMessage } from "../../components/common/StateMessage";
import { TableSkeleton } from "../../components/common/TableSkeleton";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Modal } from "../../components/ui/Modal";

const PAGE_SIZE = 25;

const ENTITY_OPTIONS = [
  { value: "", label: "All entities" },
  { value: "auth", label: "Auth" },
  { value: "user", label: "User" },
  { value: "project", label: "Project" },
  { value: "task", label: "Task" },
  { value: "leave_request", label: "Leave Request" },
];

const ACTION_OPTIONS = [
  "",
  "LOGIN_SUCCESS",
  "TOKEN_REFRESHED",
  "LOGOUT",
  "ADMIN_BOOTSTRAPPED",
  "USER_CREATED",
  "USER_UPDATED",
  "USER_STATUS_UPDATED",
  "PASSWORD_CHANGED",
  "PROJECT_CREATED",
  "PROJECT_UPDATED",
  "PROJECT_APPROVED",
  "PROJECT_REJECTED",
  "PROJECT_DELETED",
  "PROJECT_MEMBER_ADDED",
  "PROJECT_MEMBER_REMOVED",
  "TASK_CREATED",
  "TASK_UPDATED",
  "TASK_REASSIGNED",
  "TASK_STATUS_UPDATED",
  "TASK_DELETED",
  "LEAVE_SUBMITTED",
  "LEAVE_APPROVED",
  "LEAVE_REJECTED",
  "LEAVE_CANCELLED",
  "LEAVE_OVERRIDDEN",
];

const SENSITIVE_KEY_PATTERN = /password|token|secret|hash/i;

function sanitizeDisplayDetails(details) {
  if (!details || typeof details !== "object") return details;
  if (Array.isArray(details)) return details.map(sanitizeDisplayDetails);
  const clean = {};
  Object.entries(details).forEach(([key, val]) => {
    if (SENSITIVE_KEY_PATTERN.test(key)) return;
    clean[key] =
      val && typeof val === "object" ? sanitizeDisplayDetails(val) : val;
  });
  return clean;
}

function formatTimestamp(isoStr) {
  if (!isoStr) return "—";
  const parsed = new Date(isoStr);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function ActivityLogsPage() {
  const [logs, setLogs] = useState([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  const [searchQuery, setSearchQuery] = useState("");
  const [entityType, setEntityType] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [selectedLog, setSelectedLog] = useState(null);

  const loadLogs = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage("");
    try {
      const data = await activityLogService.list({
        entity_type: entityType || undefined,
        action: actionFilter || undefined,
        start_date: startDate || undefined,
        end_date: endDate || undefined,
        limit: PAGE_SIZE,
        offset,
      });
      setLogs(data.items || []);
      setTotal(data.total ?? 0);
    } catch (error) {
      setErrorMessage(
        extractApiErrorMessage(error, "Failed to load activity logs.")
      );
    } finally {
      setIsLoading(false);
    }
  }, [entityType, actionFilter, startDate, endDate, offset]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter((entry) => {
      const actorName = entry.actor?.full_name?.toLowerCase() || "";
      const actorEmail = entry.actor?.email?.toLowerCase() || "";
      const action = entry.action?.toLowerCase() || "";
      const entity = entry.entity_type?.toLowerCase() || "";
      const entityId = entry.entity_id?.toLowerCase() || "";
      return (
        actorName.includes(q) ||
        actorEmail.includes(q) ||
        action.includes(q) ||
        entity.includes(q) ||
        entityId.includes(q)
      );
    });
  }, [logs, searchQuery]);

  const handleResetFilters = () => {
    setSearchQuery("");
    setEntityType("");
    setActionFilter("");
    setStartDate("");
    setEndDate("");
    setOffset(0);
  };

  const hasFilters = Boolean(
    searchQuery || entityType || actionFilter || startDate || endDate
  );
  const currentPage = Math.floor(offset / PAGE_SIZE) + 1;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Activity Logs
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Read-only audit trail of authentication, workforce, project, and task events.
          </p>
        </div>

        <Button variant="secondary" size="sm" onClick={loadLogs}>
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Refresh
        </Button>
      </div>

      <Card>
        <div className="space-y-3 border-b border-slate-100 p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative flex-1 lg:max-w-xs">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <label htmlFor="log-search" className="sr-only">
                Search logs by actor, action, or entity
              </label>
              <input
                id="log-search"
                type="search"
                placeholder="Search actor, action, or entity..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="block w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <select
                aria-label="Filter by entity type"
                value={entityType}
                onChange={(e) => {
                  setEntityType(e.target.value);
                  setOffset(0);
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              >
                {ENTITY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by action"
                value={actionFilter}
                onChange={(e) => {
                  setActionFilter(e.target.value);
                  setOffset(0);
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              >
                <option value="">All actions</option>
                {ACTION_OPTIONS.filter(Boolean).map((act) => (
                  <option key={act} value={act}>
                    {act}
                  </option>
                ))}
              </select>

              <input
                type="date"
                aria-label="Start date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setOffset(0);
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />

              <input
                type="date"
                aria-label="End date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setOffset(0);
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />

              {hasFilters && (
                <Button variant="ghost" size="sm" onClick={handleResetFilters}>
                  Clear
                </Button>
              )}
            </div>
          </div>
        </div>

        {isLoading ? (
          <TableSkeleton rows={6} columns={5} />
        ) : errorMessage ? (
          <div className="p-6">
            <StateMessage
              type="error"
              title="Unable to load activity logs"
              description={errorMessage}
              action={
                <Button variant="secondary" size="sm" onClick={loadLogs}>
                  Retry
                </Button>
              }
            />
          </div>
        ) : filteredLogs.length === 0 ? (
          <div className="p-6">
            <StateMessage
              type="empty"
              title="No activity logs found"
              description={
                hasFilters
                  ? "Try adjusting your search or date/action filters."
                  : "Audit events will appear here as actions occur in the portal."
              }
            />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th scope="col" className="px-6 py-3.5">
                      Timestamp
                    </th>
                    <th scope="col" className="px-6 py-3.5">
                      Actor
                    </th>
                    <th scope="col" className="px-6 py-3.5">
                      Action
                    </th>
                    <th scope="col" className="px-6 py-3.5">
                      Entity
                    </th>
                    <th scope="col" className="px-6 py-3.5 text-right">
                      Details
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {filteredLogs.map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-6 py-3.5 text-xs text-slate-500">
                        {formatTimestamp(entry.created_at)}
                      </td>
                      <td className="px-6 py-3.5">
                        {entry.actor ? (
                          <div>
                            <div className="font-medium text-slate-900">
                              {entry.actor.full_name}
                            </div>
                            <div className="text-xs text-slate-500">
                              {entry.actor.email}
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-500">
                            {entry.actor_id || "System"}
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-3.5">
                        <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs font-medium text-slate-700">
                          {entry.action}
                        </span>
                      </td>
                      <td className="px-6 py-3.5">
                        <div className="capitalize text-slate-800">
                          {entry.entity_type}
                        </div>
                        {entry.entity_id && (
                          <div className="font-mono text-[11px] text-slate-400">
                            {entry.entity_id.slice(0, 8)}…
                          </div>
                        )}
                      </td>
                      <td className="px-6 py-3.5 text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setSelectedLog(entry)}
                          aria-label={`Inspect details for ${entry.action}`}
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Inspect
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-6 py-3 text-xs text-slate-500">
              <span>
                Page {currentPage} of {totalPages} ({total} total entries)
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={offset === 0}
                  onClick={() => setOffset((prev) => Math.max(0, prev - PAGE_SIZE))}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Previous
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={offset + PAGE_SIZE >= total}
                  onClick={() => setOffset((prev) => prev + PAGE_SIZE)}
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </>
        )}
      </Card>

      <Modal
        isOpen={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title={selectedLog?.action || "Activity Details"}
        subtitle={
          selectedLog ? formatTimestamp(selectedLog.created_at) : undefined
        }
        maxWidth="max-w-xl"
      >
        {selectedLog && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                  Actor
                </p>
                <p className="mt-1 text-slate-800">
                  {selectedLog.actor
                    ? `${selectedLog.actor.full_name} (${selectedLog.actor.email})`
                    : selectedLog.actor_id || "System"}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                  Entity
                </p>
                <p className="mt-1 capitalize text-slate-800">
                  {selectedLog.entity_type}
                  {selectedLog.entity_id ? ` · ${selectedLog.entity_id}` : ""}
                </p>
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-xs font-medium uppercase tracking-wider text-slate-400">
                Event Metadata
              </p>
              <pre className="max-h-64 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3.5 font-mono text-xs text-slate-800">
                {JSON.stringify(
                  sanitizeDisplayDetails(selectedLog.details) || {},
                  null,
                  2
                )}
              </pre>
            </div>

            <div className="flex justify-end border-t border-slate-100 pt-3">
              <Button variant="secondary" size="sm" onClick={() => setSelectedLog(null)}>
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
