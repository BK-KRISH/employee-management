export const PROJECT_STATUS_OPTIONS = [
  { value: "planning", label: "Planning" },
  { value: "active", label: "Active" },
  { value: "on_hold", label: "On Hold" },
  { value: "completed", label: "Completed" },
  { value: "archived", label: "Archived" },
];

export const PROJECT_STATUS_BADGES = {
  planning: "border-slate-200 bg-slate-100 text-slate-700",
  active: "border-indigo-200 bg-indigo-50 text-indigo-700",
  on_hold: "border-amber-200 bg-amber-50 text-amber-700",
  completed: "border-emerald-200 bg-emerald-50 text-emerald-700",
  archived: "border-zinc-200 bg-zinc-100 text-zinc-600",
};

export const APPROVAL_STATUS_OPTIONS = [
  { value: "pending", label: "Pending Approval" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
];

export const APPROVAL_STATUS_BADGES = {
  pending: "border-amber-200 bg-amber-50 text-amber-700",
  approved: "border-emerald-200 bg-emerald-50 text-emerald-700",
  rejected: "border-rose-200 bg-rose-50 text-rose-700",
};

export const PROJECT_PRIORITY_OPTIONS = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "critical", label: "Critical" },
];

export const PROJECT_PRIORITY_BADGES = {
  low: "border-slate-200 bg-slate-50 text-slate-600",
  medium: "border-sky-200 bg-sky-50 text-sky-700",
  high: "border-amber-200 bg-amber-50 text-amber-700",
  critical: "border-rose-200 bg-rose-50 text-rose-700",
};

export function formatProjectStatus(status) {
  const match = PROJECT_STATUS_OPTIONS.find((opt) => opt.value === status);
  return match ? match.label : status || "Unknown";
}

export function formatApprovalStatus(status) {
  const match = APPROVAL_STATUS_OPTIONS.find((opt) => opt.value === status);
  return match ? match.label : status || "Unknown";
}

export function formatProjectPriority(priority) {
  const match = PROJECT_PRIORITY_OPTIONS.find((opt) => opt.value === priority);
  return match ? match.label : priority || "Medium";
}

export function formatDisplayDate(dateStr) {
  if (!dateStr) return "—";
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}
