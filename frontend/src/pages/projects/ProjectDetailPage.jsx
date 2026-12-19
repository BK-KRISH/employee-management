import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Pencil,
  Plus,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  XCircle,
} from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { employeeService } from "../../services/employeeService";
import { projectService } from "../../services/projectService";
import { extractApiErrorMessage } from "../../utils/errors";
import {
  APPROVAL_STATUS_BADGES,
  formatApprovalStatus,
  formatDisplayDate,
  formatProjectPriority,
  formatProjectStatus,
  PROJECT_PRIORITY_BADGES,
  PROJECT_STATUS_BADGES,
} from "../../utils/projects";
import { formatTimestamp } from "../../utils/leaves";
import { ConfirmDialog } from "../../components/common/ConfirmDialog";
import { LoadingScreen } from "../../components/common/LoadingScreen";
import { StateMessage } from "../../components/common/StateMessage";
import { ProjectFormModal } from "../../components/forms/ProjectFormModal";
import { TaskFormModal } from "../../components/forms/TaskFormModal";
import { Button } from "../../components/ui/Button";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";
import { Modal } from "../../components/ui/Modal";

export function ProjectDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, role } = useAuth();

  const [project, setProject] = useState(null);
  const [members, setMembers] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [activeEmployees, setActiveEmployees] = useState([]);

  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [feedback, setFeedback] = useState("");
  const [memberError, setMemberError] = useState("");

  const [selectedUserId, setSelectedUserId] = useState("");
  const [isAddingMember, setIsAddingMember] = useState(false);
  const [removeTarget, setRemoveTarget] = useState(null);
  const [isRemovingMember, setIsRemovingMember] = useState(false);

  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);

  const [approvals, setApprovals] = useState([]);
  const [isApproving, setIsApproving] = useState(false);
  const [isRejectOpen, setIsRejectOpen] = useState(false);
  const [rejectionReason, setRejectionReason] = useState("");
  const [rejectError, setRejectError] = useState("");
  const [isRejecting, setIsRejecting] = useState(false);

  const canManage = useMemo(() => {
    if (!project) return false;
    if (role === "admin") return true;
    if (role !== "manager") return false;
    const isOwner =
      project.manager_id === user?.id || project.backup_manager_id === user?.id;
    return isOwner && project.approval_status === "approved";
  }, [project, role, user?.id]);

  const loadProjectDetails = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage("");
    try {
      const requests = [
        projectService.getById(id),
        projectService.listMembers(id),
        projectService.listTasks(id, { limit: 50, offset: 0 }),
      ];
      if (role === "admin") {
        requests.push(projectService.getApprovals(id).catch(() => []));
      }
      const [projData, membersData, tasksData, approvalsData] = await Promise.all(
        requests
      );
      setProject(projData);
      setMembers(membersData || []);
      setTasks(tasksData?.items || []);
      if (role === "admin") {
        setApprovals(approvalsData || []);
      }
    } catch (error) {
      setErrorMessage(
        extractApiErrorMessage(error, "Unable to load project details.")
      );
    } finally {
      setIsLoading(false);
    }
  }, [id, role]);

  const handleApproveProject = async () => {
    setIsApproving(true);
    setErrorMessage("");
    try {
      await projectService.approve(id);
      setFeedback("Project proposal approved.");
      await loadProjectDetails();
    } catch (error) {
      setErrorMessage(extractApiErrorMessage(error, "Failed to approve project."));
    } finally {
      setIsApproving(false);
    }
  };

  const handleRejectProject = async (event) => {
    event.preventDefault();
    if (rejectionReason.trim().length < 3) {
      setRejectError("Please provide a rejection reason (at least 3 characters).");
      return;
    }
    setRejectError("");
    setIsRejecting(true);
    try {
      await projectService.reject(id, rejectionReason.trim());
      setIsRejectOpen(false);
      setRejectionReason("");
      setFeedback("Project proposal rejected.");
      await loadProjectDetails();
    } catch (error) {
      setRejectError(extractApiErrorMessage(error, "Failed to reject project."));
    } finally {
      setIsRejecting(false);
    }
  };

  useEffect(() => {
    loadProjectDetails();
  }, [loadProjectDetails]);

  useEffect(() => {
    if (!canManage) return;
    employeeService
      .list({ is_active: true, limit: 100 })
      .then((res) => setActiveEmployees(res.items || []))
      .catch(() => setActiveEmployees([]));
  }, [canManage]);

  const availableEmployees = useMemo(() => {
    const memberIds = new Set(members.map((m) => m.user_id));
    return activeEmployees.filter((emp) => !memberIds.has(emp.id));
  }, [activeEmployees, members]);

  const handleAddMember = async (event) => {
    event.preventDefault();
    if (!selectedUserId) return;
    setMemberError("");
    setIsAddingMember(true);
    try {
      await projectService.addMember(id, selectedUserId);
      setSelectedUserId("");
      setFeedback("Team member added to the project.");
      await loadProjectDetails();
    } catch (error) {
      setMemberError(extractApiErrorMessage(error, "Failed to add member."));
    } finally {
      setIsAddingMember(false);
    }
  };

  const handleConfirmRemoveMember = async () => {
    if (!removeTarget) return;
    setIsRemovingMember(true);
    setMemberError("");
    try {
      await projectService.removeMember(id, removeTarget.user_id);
      setRemoveTarget(null);
      setFeedback("Team member removed from the project.");
      await loadProjectDetails();
    } catch (error) {
      setRemoveTarget(null);
      setMemberError(extractApiErrorMessage(error, "Failed to remove member."));
    } finally {
      setIsRemovingMember(false);
    }
  };

  const handleConfirmDeleteProject = async () => {
    setIsDeleting(true);
    try {
      await projectService.softDelete(id);
      navigate("/projects", { replace: true });
    } catch (error) {
      setIsDeleteOpen(false);
      setErrorMessage(extractApiErrorMessage(error, "Failed to delete project."));
    } finally {
      setIsDeleting(false);
    }
  };

  if (isLoading) {
    return <LoadingScreen message="Loading project details..." />;
  }

  if (errorMessage || !project) {
    return (
      <div className="space-y-4">
        <Link
          to="/projects"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Projects
        </Link>
        <StateMessage
          type="error"
          title="Unable to load project"
          description={errorMessage || "Project not found."}
          action={
            <Button variant="secondary" size="sm" onClick={loadProjectDetails}>
              Retry
            </Button>
          }
        />
      </div>
    );
  }

  const badgeStyle =
    PROJECT_STATUS_BADGES[project.status] || PROJECT_STATUS_BADGES.planning;
  const progress = Math.min(
    100,
    Math.max(0, Number(project.progress_percentage || 0))
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <Link
            to="/projects"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Projects
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              {project.name}
            </h1>
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                APPROVAL_STATUS_BADGES[project.approval_status] ||
                APPROVAL_STATUS_BADGES.pending
              }`}
            >
              {formatApprovalStatus(project.approval_status)}
            </span>
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${badgeStyle}`}
            >
              {formatProjectStatus(project.status)}
            </span>
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                PROJECT_PRIORITY_BADGES[project.priority] ||
                PROJECT_PRIORITY_BADGES.medium
              }`}
            >
              {formatProjectPriority(project.priority)} Priority
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {role === "admin" && project.approval_status === "pending" && (
            <>
              <Button
                onClick={handleApproveProject}
                isLoading={isApproving}
              >
                <ClipboardCheck className="h-4 w-4" />
                Approve Proposal
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  setRejectionReason("");
                  setRejectError("");
                  setIsRejectOpen(true);
                }}
              >
                <XCircle className="h-4 w-4" />
                Reject
              </Button>
            </>
          )}
          {canManage && (
            <>
              <Button variant="secondary" onClick={() => setIsEditOpen(true)}>
                <Pencil className="h-4 w-4" />
                Edit Project
              </Button>
              <Button variant="danger" onClick={() => setIsDeleteOpen(true)}>
                <Trash2 className="h-4 w-4" />
                Delete
              </Button>
            </>
          )}
        </div>
      </div>

      {role === "manager" && project.approval_status !== "approved" && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          This project is currently{" "}
          <strong>{formatApprovalStatus(project.approval_status)}</strong>. Team
          and task management are disabled until an Admin approves the proposal.
          {project.rejection_reason && (
            <p className="mt-1 text-xs text-rose-700">
              Rejection reason: {project.rejection_reason}
            </p>
          )}
        </div>
      )}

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

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Project Overview" />
          <CardBody className="space-y-5">
            <p className="text-sm text-slate-600">
              {project.description || "No description provided for this project."}
            </p>

            <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                  Primary Manager
                </p>
                <p className="mt-1 font-medium text-slate-900">
                  {project.manager?.full_name || "Assigned Manager"}
                </p>
                {project.manager?.email && (
                  <p className="text-xs text-slate-500">{project.manager.email}</p>
                )}
              </div>

              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                  Backup Manager
                </p>
                <p className="mt-1 font-medium text-slate-900">
                  {project.backup_manager?.full_name || "—"}
                </p>
                {project.backup_manager?.email && (
                  <p className="text-xs text-slate-500">
                    {project.backup_manager.email}
                  </p>
                )}
              </div>

              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                  Timeline
                </p>
                <p className="mt-1 flex items-center gap-1.5 text-slate-700">
                  <Calendar className="h-3.5 w-3.5 text-slate-400" />
                  {formatDisplayDate(project.start_date)} —{" "}
                  {formatDisplayDate(project.end_date)}
                </p>
              </div>

              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                  Approval Info
                </p>
                <p className="mt-1 text-slate-700">
                  {project.approver?.full_name || formatApprovalStatus(project.approval_status)}
                </p>
                {project.approved_at && (
                  <p className="text-xs text-slate-500">
                    {formatDisplayDate(project.approved_at)}
                  </p>
                )}
              </div>
            </div>

            {project.rejection_reason && role === "admin" && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                <strong>Rejection reason:</strong> {project.rejection_reason}
              </div>
            )}

            <div className="space-y-1.5 border-t border-slate-100 pt-4">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium text-slate-700">
                  Completion Progress
                </span>
                <span className="font-semibold text-slate-900">
                  {progress.toFixed(0)}%
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-indigo-600 transition-all"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Team Members"
            subtitle={`${members.length} assigned`}
            action={<Users className="h-4 w-4 text-slate-400" />}
          />
          <CardBody className="space-y-4">
            {canManage && (
              <form onSubmit={handleAddMember} className="space-y-2">
                <label
                  htmlFor="add-member-select"
                  className="block text-xs font-medium text-slate-600"
                >
                  Assign active employee
                </label>
                <div className="flex gap-2">
                  <select
                    id="add-member-select"
                    value={selectedUserId}
                    onChange={(e) => setSelectedUserId(e.target.value)}
                    className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                  >
                    <option value="">Select employee...</option>
                    {availableEmployees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.full_name} ({emp.role})
                      </option>
                    ))}
                  </select>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={!selectedUserId}
                    isLoading={isAddingMember}
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Add
                  </Button>
                </div>
                {memberError && (
                  <p role="alert" className="text-xs font-medium text-rose-600">
                    {memberError}
                  </p>
                )}
              </form>
            )}

            {members.length === 0 ? (
              <p className="text-sm text-slate-500">
                No team members assigned to this project yet.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {members.map((member) => (
                  <li
                    key={member.id}
                    className="flex items-center justify-between gap-2 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900">
                        {member.user?.full_name || member.user_id}
                      </p>
                      <p className="truncate text-xs text-slate-500">
                        {member.user?.email || "Member"}
                      </p>
                    </div>
                    {canManage && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                        onClick={() => setRemoveTarget(member)}
                        aria-label={`Remove ${member.user?.full_name || "member"}`}
                      >
                        <UserMinus className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Project Tasks"
          subtitle={`${tasks.length} active task(s) in this project`}
          action={
            <div className="flex items-center gap-3">
              {canManage && (
                <Button size="sm" onClick={() => setIsTaskModalOpen(true)}>
                  <Plus className="h-3.5 w-3.5" />
                  New Task
                </Button>
              )}
              <Link
                to="/tasks"
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
              >
                Go to Tasks →
              </Link>
            </div>
          }
        />
        <CardBody>
          {tasks.length === 0 ? (
            <StateMessage
              type="empty"
              title="No tasks created yet"
              description="Tasks added to this project will appear here and drive the project progress percentage."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th scope="col" className="px-4 py-3">
                      Task
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Status
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Priority
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Assignee
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Due Date
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {tasks.map((task) => (
                    <tr key={task.id}>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {task.title}
                      </td>
                      <td className="px-4 py-3 capitalize text-slate-600">
                        {task.status?.replace("_", " ")}
                      </td>
                      <td className="px-4 py-3 capitalize text-slate-600">
                        {task.priority}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {task.assignee?.full_name || "Unassigned"}
                      </td>
                      <td className="px-4 py-3 text-slate-500">
                        {formatDisplayDate(task.due_date)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      {role === "admin" && (
        <Card>
          <CardHeader
            title="Approval History"
            subtitle="Audit trail of proposal submissions, approvals, and rejections"
          />
          <CardBody>
            {approvals.length === 0 ? (
              <p className="text-sm text-slate-500">
                No approval events recorded yet.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 text-sm">
                {approvals.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                  >
                    <div>
                      <span className="font-semibold text-slate-900">
                        {entry.action}
                      </span>
                      <span className="ml-2 text-xs text-slate-500">
                        by {entry.actor?.full_name || "System"}
                      </span>
                      {entry.details?.rejection_reason && (
                        <p className="mt-0.5 text-xs text-rose-700">
                          Reason: {entry.details.rejection_reason}
                        </p>
                      )}
                    </div>
                    <span className="text-xs text-slate-400">
                      {formatTimestamp(entry.created_at)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      )}

      {role === "admin" && (
        <Modal
          isOpen={isRejectOpen}
          onClose={() => setIsRejectOpen(false)}
          title="Reject Project Proposal"
          subtitle={`Provide a rejection reason for "${project.name}"`}
        >
          <form onSubmit={handleRejectProject} className="space-y-4">
            {rejectError && (
              <p className="text-sm text-rose-600" role="alert">
                {rejectError}
              </p>
            )}
            <div className="space-y-1.5">
              <label
                htmlFor="proj-reject-reason"
                className="block text-sm font-medium text-slate-700"
              >
                Rejection reason
              </label>
              <textarea
                id="proj-reject-reason"
                rows={3}
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="Explain why this proposal is being rejected..."
                className="block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                required
              />
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <Button
                variant="secondary"
                onClick={() => setIsRejectOpen(false)}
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
      )}

      {canManage && (
        <>
          <ProjectFormModal
            isOpen={isEditOpen}
            mode="edit"
            project={project}
            onClose={() => setIsEditOpen(false)}
            onSaved={(updated) => {
              setIsEditOpen(false);
              setProject(updated);
              setFeedback(`Project "${updated.name}" was updated.`);
              loadProjectDetails();
            }}
          />

          <ConfirmDialog
            isOpen={Boolean(removeTarget)}
            title="Remove project member?"
            message={`Remove ${
              removeTarget?.user?.full_name || "this employee"
            } from "${project.name}"?`}
            confirmLabel="Remove member"
            confirmVariant="danger"
            isLoading={isRemovingMember}
            onConfirm={handleConfirmRemoveMember}
            onCancel={() => setRemoveTarget(null)}
          />

          <ConfirmDialog
            isOpen={isDeleteOpen}
            title="Soft-delete project?"
            message={`Are you sure you want to remove "${project.name}"? This soft-deletes the project while preserving audit history.`}
            confirmLabel="Delete project"
            confirmVariant="danger"
            isLoading={isDeleting}
            onConfirm={handleConfirmDeleteProject}
            onCancel={() => setIsDeleteOpen(false)}
          />

          <TaskFormModal
            isOpen={isTaskModalOpen}
            mode="create"
            projects={[project]}
            defaultProjectId={project.id}
            onClose={() => setIsTaskModalOpen(false)}
            onSaved={(createdTask) => {
              setIsTaskModalOpen(false);
              setFeedback(`Task "${createdTask.title}" was created.`);
              loadProjectDetails();
            }}
          />
        </>
      )}
    </div>
  );
}
