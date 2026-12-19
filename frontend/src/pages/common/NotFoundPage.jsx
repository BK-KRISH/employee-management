import { Link } from "react-router-dom";
import { FileQuestion } from "lucide-react";
import { Button } from "../../components/ui/Button";

export function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-200/80 text-slate-600">
        <FileQuestion className="h-6 w-6" aria-hidden="true" />
      </div>
      <h1 className="mt-4 text-2xl font-semibold text-slate-900">
        404 — Page not found
      </h1>
      <p className="mt-2 max-w-md text-sm text-slate-500">
        The page you requested does not exist or may have been moved.
      </p>
      <div className="mt-6">
        <Link to="/dashboard">
          <Button>Return to dashboard</Button>
        </Link>
      </div>
    </div>
  );
}
