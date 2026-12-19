import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Loader2,
  Pencil,
  Power,
  Search,
  UserPlus,
} from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { useToast } from "../../hooks/useToast";
import { employeeService } from "../../services/employeeService";
import { extractApiErrorMessage } from "../../utils/errors";
import { ConfirmDialog } from "../../components/common/ConfirmDialog";
import { StateMessage } from "../../components/common/StateMessage";
import { TableSkeleton } from "../../components/common/TableSkeleton";
import { EmployeeFormModal } from "../../components/forms/EmployeeFormModal";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";

const ROLE_BADGES = {
  admin: "border-indigo-200 bg-indigo-50 text-indigo-700",
  manager: "border-amber-200 bg-amber-50 text-amber-700",
  employee: "border-slate-200 bg-slate-100 text-slate-700",
};

function formatDate(isoString) {
  if (!isoString) return "—";
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function EmployeesPage() {
  const { user, role } = useAuth();
  const toast = useToast();
  const isAdmin = role === "admin";

  const [employees, setEmployees] = useState([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [feedback, setFeedback] = useState("");

  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const [formState, setFormState] = useState({
    isOpen: false,
    mode: "create",
    employee: null,
  });
  const [statusTarget, setStatusTarget] = useState(null);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);

  const loadEmployees = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage("");
    try {
      const isActiveParam =
        statusFilter === "" ? undefined : statusFilter === "active";
      const data = await employeeService.list({
        role: roleFilter || undefined,
        is_active: isAdmin ? isActiveParam : undefined,
        limit: 100,
        offset: 0,
      });
      setEmployees(data.items || []);
      setTotal(data.total ?? 0);
    } catch (error) {
      setErrorMessage(extractApiErrorMessage(error, "Failed to load employees."));
    } finally {
      setIsLoading(false);
    }
  }, [roleFilter, statusFilter, isAdmin]);

  useEffect(() => {
    loadEmployees();
  }, [loadEmployees]);

  const filteredEmployees = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return employees;
    return employees.filter(
      (emp) =>
        emp.full_name?.toLowerCase().includes(query) ||
        emp.email?.toLowerCase().includes(query)
    );
  }, [employees, searchQuery]);

  const handleFormSaved = (savedEmployee, actionType) => {
    setFormState({ isOpen: false, mode: "create", employee: null });
    const msg =
      actionType === "created"
        ? `Employee ${savedEmployee.full_name} was created.`
        : `Employee ${savedEmployee.full_name} was updated.`;
    setFeedback(msg);
    toast.success(msg);
    loadEmployees();
  };

  const handleConfirmStatusChange = async () => {
    if (!statusTarget) return;
    setIsUpdatingStatus(true);
    setErrorMessage("");
    try {
      const nextActive = !statusTarget.is_active;
      const updated = await employeeService.updateStatus(
        statusTarget.id,
        nextActive
      );
      setStatusTarget(null);
      setFeedback(
        `${updated.full_name} is now ${updated.is_active ? "active" : "inactive"}.`
      );
      loadEmployees();
    } catch (error) {
      setStatusTarget(null);
      setErrorMessage(
        extractApiErrorMessage(error, "Failed to update employee status.")
      );
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Employees
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {isAdmin
              ? "Manage employee accounts, roles, and access status."
              : "Browse the active employee directory for project staffing."}
          </p>
        </div>

        {isAdmin && (
          <Button
            onClick={() =>
              setFormState({ isOpen: true, mode: "create", employee: null })
            }
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            Add Employee
          </Button>
        )}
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
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-xs">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <label htmlFor="employee-search" className="sr-only">
              Search employees by name or email
            </label>
            <input
              id="employee-search"
              type="search"
              placeholder="Search by name or email..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="block w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div>
              <label htmlFor="role-filter" className="sr-only">
                Filter by role
              </label>
              <select
                id="role-filter"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              >
                <option value="">All roles</option>
                <option value="admin">Admin</option>
                <option value="manager">Manager</option>
                <option value="employee">Employee</option>
              </select>
            </div>

            {isAdmin && (
              <div>
                <label htmlFor="status-filter" className="sr-only">
                  Filter by account status
                </label>
                <select
                  id="status-filter"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                >
                  <option value="">All statuses</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
            )}

            <span className="text-xs font-medium text-slate-500">
              {filteredEmployees.length} of {total} shown
            </span>
          </div>
        </div>

        {isLoading ? (
          <TableSkeleton rows={5} columns={isAdmin ? 6 : 5} />
        ) : errorMessage ? (
          <div className="p-6">
            <StateMessage
              type="error"
              title="Unable to load employees"
              description={errorMessage}
              action={
                <Button variant="secondary" size="sm" onClick={loadEmployees}>
                  Retry
                </Button>
              }
            />
          </div>
        ) : filteredEmployees.length === 0 ? (
          <div className="p-6">
            <StateMessage
              type="empty"
              title="No employees found"
              description={
                searchQuery || roleFilter || statusFilter
                  ? "Try adjusting your search or filter criteria."
                  : "No employee records are available yet."
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th scope="col" className="px-6 py-3.5">
                    Employee
                  </th>
                  <th scope="col" className="px-6 py-3.5">
                    Department
                  </th>
                  <th scope="col" className="px-6 py-3.5">
                    Role
                  </th>
                  <th scope="col" className="px-6 py-3.5">
                    Status
                  </th>
                  <th scope="col" className="px-6 py-3.5">
                    Created
                  </th>
                  {isAdmin && (
                    <th scope="col" className="px-6 py-3.5 text-right">
                      Actions
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredEmployees.map((emp) => {
                  const isSelf = emp.id === user?.id;
                  const roleBadge = ROLE_BADGES[emp.role] || ROLE_BADGES.employee;

                  return (
                    <tr key={emp.id} className="hover:bg-slate-50/70">
                      <td className="px-6 py-4">
                        <div className="font-medium text-slate-900">
                          {emp.full_name}
                        </div>
                        <div className="text-xs text-slate-500">{emp.email}</div>
                        {emp.job_title && (
                          <div className="mt-0.5 text-xs text-slate-400">
                            {emp.job_title}
                          </div>
                        )}
                      </td>
                      <td className="px-6 py-4 text-slate-600">
                        {emp.department || "—"}
                      </td>
                      <td className="px-6 py-4">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${roleBadge}`}
                        >
                          {emp.role}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                            emp.is_active
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border-rose-200 bg-rose-50 text-rose-700"
                          }`}
                        >
                          {emp.is_active ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-slate-500">
                        {formatDate(emp.created_at)}
                      </td>
                      {isAdmin && (
                        <td className="px-6 py-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                setFormState({
                                  isOpen: true,
                                  mode: "edit",
                                  employee: emp,
                                })
                              }
                              aria-label={`Edit ${emp.full_name}`}
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              Edit
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={isSelf && emp.is_active}
                              title={
                                isSelf && emp.is_active
                                  ? "You cannot deactivate your own account"
                                  : undefined
                              }
                              onClick={() => setStatusTarget(emp)}
                              aria-label={
                                emp.is_active
                                  ? `Deactivate ${emp.full_name}`
                                  : `Activate ${emp.full_name}`
                              }
                            >
                              <Power className="h-3.5 w-3.5" aria-hidden="true" />
                              {emp.is_active ? "Deactivate" : "Activate"}
                            </Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {isAdmin && (
        <>
          <EmployeeFormModal
            isOpen={formState.isOpen}
            mode={formState.mode}
            employee={formState.employee}
            onClose={() =>
              setFormState({ isOpen: false, mode: "create", employee: null })
            }
            onSaved={handleFormSaved}
          />

          <ConfirmDialog
            isOpen={Boolean(statusTarget)}
            title={
              statusTarget?.is_active
                ? "Deactivate employee account?"
                : "Activate employee account?"
            }
            message={
              statusTarget?.is_active
                ? `Deactivating ${statusTarget.full_name} (${statusTarget.email}) will immediately revoke their active sessions and block login.`
                : `Activating ${statusTarget?.full_name} (${statusTarget?.email}) will restore their portal access.`
            }
            confirmLabel={statusTarget?.is_active ? "Deactivate" : "Activate"}
            confirmVariant={statusTarget?.is_active ? "danger" : "primary"}
            isLoading={isUpdatingStatus}
            onConfirm={handleConfirmStatusChange}
            onCancel={() => setStatusTarget(null)}
          />
        </>
      )}
    </div>
  );
}
