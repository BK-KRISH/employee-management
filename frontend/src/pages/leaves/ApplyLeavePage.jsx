import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertCircle, ArrowLeft, CalendarPlus } from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { useToast } from "../../hooks/useToast";
import { leaveService } from "../../services/leaveService";
import { extractApiErrorMessage } from "../../utils/errors";
import { Button } from "../../components/ui/Button";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";

export function ApplyLeavePage() {
  const navigate = useNavigate();
  const { role } = useAuth();
  const toast = useToast();
  const myLeavesPath = role === "manager" ? "/leaves/my" : "/leaves";

  const [form, setForm] = useState({
    start_date: "",
    end_date: "",
    reason: "",
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleChange = (field) => (event) => {
    setForm((prev) => ({ ...prev, [field]: event.target.value }));
  };

  const validate = () => {
    const errors = {};
    if (!form.start_date) {
      errors.start_date = "Start date is required.";
    }
    if (!form.end_date) {
      errors.end_date = "End date is required.";
    } else if (form.start_date && form.end_date < form.start_date) {
      errors.end_date = "End date must be on or after start date.";
    }
    if (!form.reason.trim()) {
      errors.reason = "Please provide a reason for your leave request.";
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
      await leaveService.submit({
        start_date: form.start_date,
        end_date: form.end_date,
        reason: form.reason.trim(),
      });
      toast.success("Leave request submitted successfully.");
      navigate(myLeavesPath, { replace: true });
    } catch (error) {
      setServerError(
        extractApiErrorMessage(error, "Failed to submit leave request.")
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link
          to={myLeavesPath}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to My Leave Requests
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">
          Apply for Leave
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Submit a leave request for your reporting Manager or Admin to review.
        </p>
      </div>

      <Card>
        <CardHeader title="Leave Application Form" />
        <CardBody>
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

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                id="leave-start-date"
                name="start_date"
                type="date"
                label="Start date"
                value={form.start_date}
                onChange={handleChange("start_date")}
                error={fieldErrors.start_date}
                required
              />
              <Input
                id="leave-end-date"
                name="end_date"
                type="date"
                label="End date"
                value={form.end_date}
                onChange={handleChange("end_date")}
                error={fieldErrors.end_date}
                required
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="leave-reason"
                className="block text-sm font-medium text-slate-700"
              >
                Reason
              </label>
              <textarea
                id="leave-reason"
                name="reason"
                rows={4}
                value={form.reason}
                onChange={handleChange("reason")}
                placeholder="Describe the reason for your leave request..."
                className="block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                required
              />
              {fieldErrors.reason && (
                <p className="text-xs text-rose-600">{fieldErrors.reason}</p>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
              <Button
                variant="secondary"
                onClick={() => navigate(myLeavesPath)}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button type="submit" isLoading={isSubmitting}>
                <CalendarPlus className="h-4 w-4" />
                Submit Leave Request
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
