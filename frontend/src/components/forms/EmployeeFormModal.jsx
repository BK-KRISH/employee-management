import { useEffect, useState } from "react";
import { AlertCircle } from "lucide-react";
import { employeeService } from "../../services/employeeService";
import { extractApiErrorMessage } from "../../utils/errors";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Modal } from "../ui/Modal";

const INITIAL_CREATE_STATE = {
  full_name: "",
  email: "",
  role: "employee",
  password: "",
  department: "",
  job_title: "",
  phone: "",
};

export function EmployeeFormModal({ isOpen, mode, employee, onClose, onSaved }) {
  const isEdit = mode === "edit" && Boolean(employee);
  const [form, setForm] = useState(INITIAL_CREATE_STATE);
  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setFieldErrors({});
    setServerError("");

    if (isEdit) {
      setForm({
        full_name: employee.full_name || "",
        email: employee.email || "",
        role: employee.role || "employee",
        password: "",
        department: employee.department || "",
        job_title: employee.job_title || "",
        phone: employee.phone || "",
      });
    } else {
      setForm(INITIAL_CREATE_STATE);
    }
  }, [isOpen, isEdit, employee]);

  const handleChange = (field) => (event) => {
    setForm((prev) => ({ ...prev, [field]: event.target.value }));
  };

  const validate = () => {
    const errors = {};
    if (form.full_name.trim().length < 2) {
      errors.full_name = "Full name must be at least 2 characters.";
    }
    if (!isEdit) {
      if (!form.email.trim()) {
        errors.email = "Email address is required.";
      } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
        errors.email = "Enter a valid email address.";
      }
      if (form.password.length < 8) {
        errors.password = "Password must be at least 8 characters.";
      }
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
        saved = await employeeService.update(employee.id, {
          full_name: form.full_name.trim(),
          role: form.role,
          department: form.department.trim() || null,
          job_title: form.job_title.trim() || null,
          phone: form.phone.trim() || null,
        });
      } else {
        saved = await employeeService.create({
          email: form.email.trim(),
          password: form.password,
          full_name: form.full_name.trim(),
          role: form.role,
          department: form.department.trim() || null,
          job_title: form.job_title.trim() || null,
          phone: form.phone.trim() || null,
        });
      }
      onSaved(saved, isEdit ? "updated" : "created");
    } catch (error) {
      setServerError(
        extractApiErrorMessage(
          error,
          isEdit ? "Failed to update employee." : "Failed to create employee."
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
      title={isEdit ? "Edit Employee" : "Add Employee"}
      subtitle={
        isEdit
          ? `Update account details for ${employee?.email}`
          : "Provision a new employee account in the portal."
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

        <Input
          id="emp-full-name"
          name="full_name"
          label="Full name"
          placeholder="Jane Doe"
          value={form.full_name}
          onChange={handleChange("full_name")}
          error={fieldErrors.full_name}
          required
        />

        {isEdit ? (
          <Input
            id="emp-email-readonly"
            name="email"
            label="Work email"
            value={form.email}
            disabled
            className="bg-slate-50 text-slate-500"
          />
        ) : (
          <Input
            id="emp-email"
            name="email"
            type="email"
            label="Work email"
            placeholder="jane.doe@company.com"
            value={form.email}
            onChange={handleChange("email")}
            error={fieldErrors.email}
            required
          />
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="emp-role"
              className="block text-sm font-medium text-slate-700"
            >
              Role
            </label>
            <select
              id="emp-role"
              name="role"
              value={form.role}
              onChange={handleChange("role")}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            >
              <option value="employee">Employee</option>
              <option value="manager">Manager</option>
              <option value="admin">Admin</option>
            </select>
          </div>

          <Input
            id="emp-department"
            name="department"
            label="Department"
            placeholder="Engineering"
            value={form.department}
            onChange={handleChange("department")}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            id="emp-job-title"
            name="job_title"
            label="Job title"
            placeholder="Software Engineer"
            value={form.job_title}
            onChange={handleChange("job_title")}
          />

          <Input
            id="emp-phone"
            name="phone"
            label="Phone"
            placeholder="+1-555-0100"
            value={form.phone}
            onChange={handleChange("phone")}
          />
        </div>

        {!isEdit && (
          <Input
            id="emp-password"
            name="password"
            type="password"
            label="Temporary password"
            placeholder="Minimum 8 characters"
            value={form.password}
            onChange={handleChange("password")}
            error={fieldErrors.password}
            hint="Employee can change this password after signing in."
            required
          />
        )}

        <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" isLoading={isSubmitting}>
            {isEdit ? "Save changes" : "Create employee"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
