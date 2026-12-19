export const TASK_STATUS_OPTIONS = [
  { value: "todo", label: "To Do" },
  { value: "in_progress", label: "In Progress" },
  { value: "in_review", label: "In Review" },
  { value: "done", label: "Done" },
];

export const TASK_PRIORITY_OPTIONS = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "critical", label: "Critical" },
];

export const TASK_STATUS_BADGES = {
  todo: "border-slate-200 bg-slate-100 text-slate-700",
  in_progress: "border-indigo-200 bg-indigo-50 text-indigo-700",
  in_review: "border-amber-200 bg-amber-50 text-amber-700",
  done: "border-emerald-200 bg-emerald-50 text-emerald-700",
};

export const TASK_PRIORITY_BADGES = {
  low: "border-slate-200 bg-slate-50 text-slate-600",
  medium: "border-sky-200 bg-sky-50 text-sky-700",
  high: "border-orange-200 bg-orange-50 text-orange-700",
  critical: "border-rose-200 bg-rose-50 text-rose-700",
};

/**
 * Matches backend TaskService._ALLOWED_TRANSITIONS for Employee workflow updates.
 */
export const EMPLOYEE_ALLOWED_TRANSITIONS = {
  todo: ["todo", "in_progress"],
  in_progress: ["in_progress", "in_review", "todo"],
  in_review: ["in_review", "done", "in_progress"],
  done: ["done", "in_review"],
};

export function formatTaskStatus(status) {
  const match = TASK_STATUS_OPTIONS.find((opt) => opt.value === status);
  return match ? match.label : status || "Unknown";
}

export function formatTaskPriority(priority) {
  const match = TASK_PRIORITY_OPTIONS.find((opt) => opt.value === priority);
  return match ? match.label : priority || "Medium";
}

export function getAllowedStatusesForUser(currentStatus, isManagerOrAdmin) {
  if (isManagerOrAdmin) {
    return TASK_STATUS_OPTIONS;
  }
  const allowed = EMPLOYEE_ALLOWED_TRANSITIONS[currentStatus] || [currentStatus];
  return TASK_STATUS_OPTIONS.filter((opt) => allowed.includes(opt.value));
}
