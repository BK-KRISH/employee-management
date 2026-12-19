import { LogOut, Menu } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import { Button } from "../ui/Button";

const ROLE_BADGE_STYLES = {
  admin: "bg-indigo-50 text-indigo-700 border-indigo-200",
  manager: "bg-amber-50 text-amber-700 border-amber-200",
  employee: "bg-emerald-50 text-emerald-700 border-emerald-200",
};

export function Topbar({ onOpenSidebar }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  const roleKey = user?.role || "employee";
  const badgeStyle = ROLE_BADGE_STYLES[roleKey] || ROLE_BADGE_STYLES.employee;

  return (
    <header className="flex h-16 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenSidebar}
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 lg:hidden"
          aria-label="Open navigation menu"
        >
          <Menu className="h-5 w-5" />
        </button>
        <span className="hidden text-sm font-medium text-slate-500 sm:inline">
          Employee &amp; Project Management Portal
        </span>
      </div>

      <div className="flex items-center gap-3 sm:gap-4">
        {user && (
          <Link
            to="/profile"
            title="Open profile & settings"
            className="flex items-center gap-2.5 rounded-lg px-2 py-1 text-right transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <div className="hidden sm:block">
              <p className="text-sm font-medium text-slate-900">{user.full_name}</p>
              <p className="text-xs text-slate-500">{user.email}</p>
            </div>
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${badgeStyle}`}
            >
              {roleKey}
            </span>
          </Link>
        )}

        <Button
          variant="secondary"
          size="sm"
          onClick={handleLogout}
          aria-label="Sign out"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Sign out</span>
        </Button>
      </div>
    </header>
  );
}
