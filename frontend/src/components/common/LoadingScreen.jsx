import { Loader2 } from "lucide-react";

export function LoadingScreen({ message = "Loading workspace..." }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4"
    >
      <div className="flex flex-col items-center gap-3 rounded-xl border border-slate-200 bg-white px-8 py-6 shadow-xs">
        <Loader2 className="h-7 w-7 animate-spin text-indigo-600" aria-hidden="true" />
        <p className="text-sm font-medium text-slate-600">{message}</p>
      </div>
    </div>
  );
}
