import { useEffect, useState } from "react";
import { AlertCircle, Info } from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { employeeService } from "../../services/employeeService";
import { projectService } from "../../services/projectService";
import { extractApiErrorMessage } from "../../utils/errors";
import {
  PROJECT_PRIORITY_OPTIONS,
  PROJECT_STATUS_OPTIONS,
} from "../../utils/projects";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Modal } from "../ui/Modal";

const INITIAL_STATE = {
  name: "",
  description: "",
  status: "planning",
  priority: "medium",
  start_date: "",
  end_date: "",
  manager_id: "",
  backup_manager_id: "",
};

export function ProjectFormModal({ isOpen, mode, project, onClose, onSaved }) {
  const { user, role } = useAuth();
  const isAdmin = role === "admin";
  const isEdit = mode === "edit" && Boolean(project);

  const [form, setForm] = useState(INITIAL_STATE);
  const [managers, setManagers] = useState([]);
  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setFieldErrors({});
    setServerError("");

    employeeService
      .list({ role: "manager", is_active: true, limit: 100 })
      .then((res) => setManagers(res.items || []))
      .catch(() => setManagers([]));

    if (isEdit) {
      setForm({
        name: project.name || "",
        description: project.description || "",
        status: project.status || "planning",
        priority: project.priority || "medium",
        start_date: project.start_date || "",
        end_date: project.end_date || "",
        manager_id: project.manager_id || "",
        backup_manager_id: project.backup_manager_id || "",
      });
    } else {
      setForm({
        ...INITIAL_STATE,
        manager_id: !isAdmin && user?.id ? user.id : "",
      });
    }
  }, [isOpen, isEdit, isAdmin, project, user?.id]);

  const handleChange = (field) => (event) => {
    setForm((prev) => ({ ...prev, [field]: event.target.value }));
  };

  const validate = () => {
    const errors = {};
    if (form.name.trim().length < 2) {
      errors.name = "Project name must be at least 2 characters.";
    }
    if (form.start_date && form.end_date && form.end_date < form.start_date) {
      errors.end_date = "End date cannot be earlier than start date.";
    }
    if (!isEdit) {
      if (isAdmin && !form.manager_id) {
        errors.manager_id = "Primary Manager is required.";
      }
      if (!form.backup_manager_id) {
        errors.backup_manager_id = "Backup Manager is required.";
      }
    }
    const effectivePrimary = form.manager_id || (!isAdmin ? user?.id : "");
    if (
      effectivePrimary &&
      form.backup_manager_id &&
      effectivePrimary === form.backup_manager_id
    ) {
      errors.backup_manager_id =
        "Backup Manager must be different from the Primary Manager.";
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setServerError("");
    if (!validate()) return;

    setIsSubmitting(true);
    try {
      let saved;
      if (isEdit) {
        const updatePayload = {
          name: form.name.trim(),
          description: form.description.trim() || null,
          status: form.status,
          priority: form.priority,
          start_date: form.start_date || null,
          end_date: form.end_date || null,
        };
        if (isAdmin && form.manager_id) {
          updatePayload.manager_id = form.manager_id;
        }
        if (form.backup_manager_id) {
          updatePayload.backup_manager_id = form.backup_manager_id;
        }
        saved = await projectService.update(project.id, updatePayload);
      } else {
        const payload = {
          name: form.name.trim(),
          description: form.description.trim() || null,
          status: form.status,
          priority: form.priority,
          start_date: form.start_date || null,
          end_date: form.end_date || null,
          backup_manager_id: form.backup_manager_id || null,
        };
        if (form.manager_id) {
          payload.manager_id = form.manager_id;
        }
        saved = await projectService.create(payload);
      }
      onSaved(saved, isEdit ? "updated" : "created");
    } catch (error) {
      setServerError(
        extractApiErrorMessage(
          error,
          isEdit ? "Failed to update project." : "Failed to create project."
        )
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        isEdit
          ? "Edit Project"
          : isAdmin
          ? "New Project"
          : "Submit Project Proposal"
      }
      subtitle={
        isEdit
          ? `Update details for ${project?.name}`
          : "Assign Primary and Backup Managers and configure timeline."
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {!isEdit && !isAdmin && (
          <div className="flex items-start gap-2.5 rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs text-sky-800">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
            <span>
              Manager-created projects start in <strong>Pending Approval</strong>{" "}
              status until reviewed by an Admin.
            </span>
          </div>
        )}

        {serverError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{serverError}</span>
          </div>
        )}

        <Input
          id="proj-name"
          name="name"
          label="Project name"
          placeholder="Cloud Migration Phase 1"
          value={form.name}
          onChange={handleChange("name")}
          error={fieldErrors.name}
          required
        />

        <div className="space-y-1.5">
          <label
            htmlFor="proj-description"
            className="block text-sm font-medium text-slate-700"
          >
            Description
          </label>
          <textarea
            id="proj-description"
            name="description"
            rows={3}
            placeholder="Scope, goals, and key deliverables..."
            value={form.description}
            onChange={handleChange("description")}
            className="block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="proj-status"
              className="block text-sm font-medium text-slate-700"
            >
              Operational status
            </label>
            <select
              id="proj-status"
              name="status"
              value={form.status}
              onChange={handleChange("status")}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            >
              {PROJECT_STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="proj-priority"
              className="block text-sm font-medium text-slate-700"
            >
              Priority
            </label>
            <select
              id="proj-priority"
              name="priority"
              value={form.priority}
              onChange={handleChange("priority")}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            >
              {PROJECT_PRIORITY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {(isAdmin || !isEdit) && (
            <div className="space-y-1.5">
              <label
                htmlFor="proj-manager"
                className="block text-sm font-medium text-slate-700"
              >
                Primary Manager
              </label>
              <select
                id="proj-manager"
                name="manager_id"
                value={form.manager_id}
                onChange={handleChange("manager_id")}
                disabled={!isAdmin}
                className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-50 disabled:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              >
                <option value="">Select Primary Manager</option>
                {managers.map((mgr) => (
                  <option key={mgr.id} value={mgr.id}>
                    {mgr.full_name}
                  </option>
                ))}
              </select>
              {fieldErrors.manager_id && (
                <p className="text-xs text-rose-600">{fieldErrors.manager_id}</p>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="proj-backup-manager"
              className="block text-sm font-medium text-slate-700"
            >
              Backup Manager
            </label>
            <select
              id="proj-backup-manager"
              name="backup_manager_id"
              value={form.backup_manager_id}
              onChange={handleChange("backup_manager_id")}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            >
              <option value="">Select Backup Manager</option>
              {managers.map((mgr) => (
                <option key={mgr.id} value={mgr.id}>
                  {mgr.full_name}
                </option>
              ))}
            </select>
            {fieldErrors.backup_manager_id && (
              <p className="text-xs text-rose-600">
                {fieldErrors.backup_manager_id}
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            id="proj-start-date"
            name="start_date"
            type="date"
            label="Start date"
            value={form.start_date}
            onChange={handleChange("start_date")}
          />

          <Input
            id="proj-end-date"
            name="end_date"
            type="date"
            label="End date"
            value={form.end_date}
            onChange={handleChange("end_date")}
            error={fieldErrors.end_date}
          />
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" isLoading={isSubmitting}>
            {isEdit
              ? "Save changes"
              : isAdmin
              ? "Create project"
              : "Submit proposal"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
