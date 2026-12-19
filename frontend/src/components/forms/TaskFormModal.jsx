import { useEffect, useState } from "react";
import { AlertCircle } from "lucide-react";
import { projectService } from "../../services/projectService";
import { taskService } from "../../services/taskService";
import { extractApiErrorMessage } from "../../utils/errors";
import { TASK_PRIORITY_OPTIONS, TASK_STATUS_OPTIONS } from "../../utils/tasks";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Modal } from "../ui/Modal";

const INITIAL_STATE = {
  project_id: "",
  title: "",
  description: "",
  status: "todo",
  priority: "medium",
  due_date: "",
  assignee_id: "",
};

export function TaskFormModal({
  isOpen,
  mode,
  task,
  projects = [],
  defaultProjectId = "",
  onClose,
  onSaved,
}) {
  const isEdit = mode === "edit" && Boolean(task);
  const [form, setForm] = useState(INITIAL_STATE);
  const [eligibleAssignees, setEligibleAssignees] = useState([]);
  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setFieldErrors({});
    setServerError("");

    if (isEdit) {
      setForm({
        project_id: task.project_id || "",
        title: task.title || "",
        description: task.description || "",
        status: task.status || "todo",
        priority: task.priority || "medium",
        due_date: task.due_date || "",
        assignee_id: task.assignee_id || "",
      });
    } else {
      const initialProjectId =
        defaultProjectId || (projects.length === 1 ? projects[0].id : "");
      setForm({ ...INITIAL_STATE, project_id: initialProjectId });
    }
  }, [isOpen, isEdit, task, defaultProjectId, projects]);

  useEffect(() => {
    if (!isOpen || !form.project_id) {
      setEligibleAssignees([]);
      return;
    }

    let isMounted = true;
    const selectedProj = projects.find((p) => p.id === form.project_id);

    projectService
      .listMembers(form.project_id)
      .then((members) => {
        if (!isMounted) return;
        const byId = new Map();
        if (selectedProj?.manager) {
          byId.set(selectedProj.manager.id, selectedProj.manager);
        }
        (members || []).forEach((m) => {
          if (m.user) {
            byId.set(m.user.id, m.user);
          }
        });
        setEligibleAssignees(Array.from(byId.values()));
      })
      .catch(() => {
        if (isMounted) setEligibleAssignees([]);
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen, form.project_id, projects]);

  const handleChange = (field) => (event) => {
    setForm((prev) => ({ ...prev, [field]: event.target.value }));
  };

  const validate = () => {
    const errors = {};
    if (!isEdit && !form.project_id) {
      errors.project_id = "Please select a project.";
    }
    if (form.title.trim().length < 2) {
      errors.title = "Task title must be at least 2 characters.";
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
        saved = await taskService.update(task.id, {
          title: form.title.trim(),
          description: form.description.trim() || null,
          status: form.status,
          priority: form.priority,
          due_date: form.due_date || null,
          assignee_id: form.assignee_id || null,
        });
      } else {
        saved = await taskService.create(form.project_id, {
          title: form.title.trim(),
          description: form.description.trim() || null,
          status: form.status,
          priority: form.priority,
          due_date: form.due_date || null,
          assignee_id: form.assignee_id || null,
        });
      }
      onSaved(saved, isEdit ? "updated" : "created");
    } catch (error) {
      setServerError(
        extractApiErrorMessage(
          error,
          isEdit ? "Failed to update task." : "Failed to create task."
        )
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const selectedProjectName =
    projects.find((p) => p.id === form.project_id)?.name || form.project_id;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEdit ? "Edit Task" : "New Task"}
      subtitle={
        isEdit
          ? `Update task details in ${selectedProjectName}`
          : "Create a task and assign it to an eligible project member."
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {serverError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{serverError}</span>
          </div>
        )}

        {isEdit || defaultProjectId ? (
          <Input
            id="task-project-readonly"
            name="project"
            label="Project"
            value={selectedProjectName}
            disabled
            className="bg-slate-50 text-slate-500"
          />
        ) : (
          <div className="space-y-1.5">
            <label
              htmlFor="task-project"
              className="block text-sm font-medium text-slate-700"
            >
              Project
            </label>
            <select
              id="task-project"
              name="project_id"
              value={form.project_id}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  project_id: e.target.value,
                  assignee_id: "",
                }))
              }
              className={`block w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 ${
                fieldErrors.project_id
                  ? "border-rose-400 focus:border-rose-500 focus:ring-rose-200"
                  : "border-slate-300 focus:border-indigo-500 focus:ring-indigo-100"
              }`}
            >
              <option value="">Select a project...</option>
              {projects.map((proj) => (
                <option key={proj.id} value={proj.id}>
                  {proj.name}
                </option>
              ))}
            </select>
            {fieldErrors.project_id && (
              <p role="alert" className="text-xs font-medium text-rose-600">
                {fieldErrors.project_id}
              </p>
            )}
          </div>
        )}

        <Input
          id="task-title"
          name="title"
          label="Task title"
          placeholder="Implement API endpoint"
          value={form.title}
          onChange={handleChange("title")}
          error={fieldErrors.title}
          required
        />

        <div className="space-y-1.5">
          <label
            htmlFor="task-description"
            className="block text-sm font-medium text-slate-700"
          >
            Description
          </label>
          <textarea
            id="task-description"
            name="description"
            rows={3}
            placeholder="Acceptance criteria and implementation notes..."
            value={form.description}
            onChange={handleChange("description")}
            className="block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="task-status"
              className="block text-sm font-medium text-slate-700"
            >
              Status
            </label>
            <select
              id="task-status"
              name="status"
              value={form.status}
              onChange={handleChange("status")}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            >
              {TASK_STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="task-priority"
              className="block text-sm font-medium text-slate-700"
            >
              Priority
            </label>
            <select
              id="task-priority"
              name="priority"
              value={form.priority}
              onChange={handleChange("priority")}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            >
              {TASK_PRIORITY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="task-assignee"
              className="block text-sm font-medium text-slate-700"
            >
              Primary assignee
            </label>
            <select
              id="task-assignee"
              name="assignee_id"
              value={form.assignee_id}
              onChange={handleChange("assignee_id")}
              disabled={!form.project_id}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100 disabled:bg-slate-50"
            >
              <option value="">Unassigned</option>
              {eligibleAssignees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.full_name} ({emp.role})
                </option>
              ))}
            </select>
          </div>

          <Input
            id="task-due-date"
            name="due_date"
            type="date"
            label="Due date"
            value={form.due_date}
            onChange={handleChange("due_date")}
          />
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" isLoading={isSubmitting}>
            {isEdit ? "Save changes" : "Create task"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
