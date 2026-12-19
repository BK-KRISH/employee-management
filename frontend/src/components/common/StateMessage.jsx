import { AlertCircle, Inbox } from "lucide-react";

export function StateMessage({
  type = "empty",
  title,
  description,
  action,
}) {
  const isError = type === "error";
  const Icon = isError ? AlertCircle : Inbox;

  return (
    <div
      role={isError ? "alert" : "status"}
      className={`flex flex-col items-center justify-center rounded-xl border px-6 py-10 text-center ${
        isError
          ? "border-rose-200 bg-rose-50/60 text-rose-900"
          : "border-slate-200 bg-white text-slate-700"
      }`}
    >
      <div
        className={`mb-3 flex h-11 w-11 items-center justify-center rounded-full ${
          isError ? "bg-rose-100 text-rose-600" : "bg-slate-100 text-slate-500"
        }`}
      >
        <Icon className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="text-sm font-semibold">{title}</h3>
      {description && (
        <p className="mt-1 max-w-md text-sm opacity-80">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
