import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Calendar,
  CheckCircle2,
  FolderPlus,
  Loader2,
  Pencil,
  Search,
  Trash2,
  UserCheck,
} from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { projectService } from "../../services/projectService";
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
import { ConfirmDialog } from "../../components/common/ConfirmDialog";
import { StateMessage } from "../../components/common/StateMessage";
import { ProjectFormModal } from "../../components/forms/ProjectFormModal";
import { Button } from "../../components/ui/Button";
import { Card, CardBody } from "../../components/ui/Card";

export function ProjectsPage() {
  const { user, role } = useAuth();
  const canCreate = role === "admin" || role === "manager";

  const [projects, setProjects] = useState([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [feedback, setFeedback] = useState("");

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [approvalFilter, setApprovalFilter] = useState("");

  const [formState, setFormState] = useState({
    isOpen: false,
    mode: "create",
    project: null,
  });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const canManageProject = useCallback(
    (proj) => {
      if (role === "admin") return true;
      if (role !== "manager") return false;
      const isOwner =
        proj.manager_id === user?.id || proj.backup_manager_id === user?.id;
      return isOwner && proj.approval_status === "approved";
    },
    [role, user?.id]
  );

  const loadProjects = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage("");
    try {
      const data = await projectService.list({
        status: statusFilter || undefined,
        approval_status: approvalFilter || undefined,
        limit: 100,
        offset: 0,
      });
      setProjects(data.items || []);
      setTotal(data.total ?? 0);
    } catch (error) {
      setErrorMessage(extractApiErrorMessage(error, "Failed to load projects."));
    } finally {
      setIsLoading(false);
    }
  }, [statusFilter, approvalFilter]);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter((proj) => proj.name?.toLowerCase().includes(q));
  }, [projects, searchQuery]);

  const handleSaved = (savedProject, actionType) => {
    setFormState({ isOpen: false, mode: "create", project: null });
    setFeedback(
      actionType === "created"
        ? `Project "${savedProject.name}" was created.`
        : `Project "${savedProject.name}" was updated.`
    );
    loadProjects();
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    setErrorMessage("");
    try {
      await projectService.softDelete(deleteTarget.id);
      const deletedName = deleteTarget.name;
      setDeleteTarget(null);
      setFeedback(`Project "${deletedName}" was archived/removed.`);
      loadProjects();
    } catch (error) {
      setDeleteTarget(null);
      setErrorMessage(extractApiErrorMessage(error, "Failed to delete project."));
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Projects
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Track project timelines, team allocations, and task progress.
          </p>
        </div>

        {canCreate && (
          <Button
            onClick={() =>
              setFormState({ isOpen: true, mode: "create", project: null })
            }
          >
            <FolderPlus className="h-4 w-4" aria-hidden="true" />
            New Project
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
            <label htmlFor="project-search" className="sr-only">
              Search projects by name
            </label>
            <input
              id="project-search"
              type="search"
              placeholder="Search projects by name..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="block w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div>
              <label htmlFor="project-approval-filter" className="sr-only">
                Filter by approval status
              </label>
              <select
                id="project-approval-filter"
                value={approvalFilter}
                onChange={(e) => setApprovalFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              >
                <option value="">All approvals</option>
                {APPROVAL_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="project-status-filter" className="sr-only">
                Filter by project status
              </label>
              <select
                id="project-status-filter"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              >
                <option value="">All statuses</option>
                {PROJECT_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <span className="text-xs font-medium text-slate-500">
              {filteredProjects.length} of {total} shown
            </span>
          </div>
        </div>

        <CardBody>
          {isLoading ? (
            <div className="flex items-center justify-center gap-2.5 py-14 text-sm text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
              <span>Loading projects...</span>
            </div>
          ) : errorMessage ? (
            <StateMessage
              type="error"
              title="Unable to load projects"
              description={errorMessage}
              action={
                <Button variant="secondary" size="sm" onClick={loadProjects}>
                  Retry
                </Button>
              }
            />
          ) : filteredProjects.length === 0 ? (
            <StateMessage
              type="empty"
              title="No projects found"
              description={
                searchQuery || statusFilter
                  ? "Try adjusting your search or status filter."
                  : canCreate
                  ? "Create your first project to begin tracking progress."
                  : "You have not been assigned to any projects yet."
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
              {filteredProjects.map((proj) => {
                const badgeStyle =
                  PROJECT_STATUS_BADGES[proj.status] || PROJECT_STATUS_BADGES.planning;
                const approvalBadge =
                  APPROVAL_STATUS_BADGES[proj.approval_status] ||
                  APPROVAL_STATUS_BADGES.pending;
                const priorityBadge =
                  PROJECT_PRIORITY_BADGES[proj.priority] ||
                  PROJECT_PRIORITY_BADGES.medium;
                const progress = Math.min(
                  100,
                  Math.max(0, Number(proj.progress_percentage || 0))
                );
                const manageable = canManageProject(proj);

                return (
                  <div
                    key={proj.id}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition-shadow hover:shadow-sm"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <Link
                          to={`/projects/${proj.id}`}
                          className="text-base font-semibold text-slate-900 hover:text-indigo-600"
                        >
                          {proj.name}
                        </Link>
                        <span
                          className={`inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${approvalBadge}`}
                        >
                          {formatApprovalStatus(proj.approval_status)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${badgeStyle}`}
                        >
                          {formatProjectStatus(proj.status)}
                        </span>
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${priorityBadge}`}
                        >
                          {formatProjectPriority(proj.priority)}
                        </span>
                      </div>

                      <p className="line-clamp-2 text-sm text-slate-500">
                        {proj.description || "No description provided."}
                      </p>

                      <div className="space-y-1.5 text-xs text-slate-500">
                        <div className="flex items-center gap-1.5">
                          <UserCheck className="h-3.5 w-3.5 text-slate-400" />
                          <span>
                            Primary: {proj.manager?.full_name || "Assigned Manager"}
                          </span>
                        </div>
                        {proj.backup_manager && (
                          <div className="flex items-center gap-1.5">
                            <UserCheck className="h-3.5 w-3.5 text-slate-400" />
                            <span>Backup: {proj.backup_manager.full_name}</span>
                          </div>
                        )}
                        <div className="flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5 text-slate-400" />
                          <span>
                            {formatDisplayDate(proj.start_date)} —{" "}
                            {formatDisplayDate(proj.end_date)}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-1 pt-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-600">Progress</span>
                          <span className="font-semibold text-slate-900">
                            {progress.toFixed(0)}%
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-indigo-600 transition-all"
                            style={{ width: `${progress}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="mt-5 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                      <Link
                        to={`/projects/${proj.id}`}
                        className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                      >
                        View details →
                      </Link>

                      {manageable && (
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              setFormState({
                                isOpen: true,
                                mode: "edit",
                                project: proj,
                              })
                            }
                            aria-label={`Edit ${proj.name}`}
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            Edit
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                            onClick={() => setDeleteTarget(proj)}
                            aria-label={`Delete ${proj.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Delete
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardBody>
      </Card>

      {canCreate && (
        <>
          <ProjectFormModal
            isOpen={formState.isOpen}
            mode={formState.mode}
            project={formState.project}
            onClose={() =>
              setFormState({ isOpen: false, mode: "create", project: null })
            }
            onSaved={handleSaved}
          />

          <ConfirmDialog
            isOpen={Boolean(deleteTarget)}
            title="Soft-delete project?"
            message={`Are you sure you want to remove "${deleteTarget?.name}"? The project will be soft-deleted and hidden from active directories while preserving audit history.`}
            confirmLabel="Delete project"
            confirmVariant="danger"
            isLoading={isDeleting}
            onConfirm={handleConfirmDelete}
            onCancel={() => setDeleteTarget(null)}
          />
        </>
      )}
    </div>
  );
}
