import { NavLink } from "react-router-dom";
import {
  Activity,
  BarChart3,
  Building2,
  CalendarCheck2,
  CalendarPlus,
  CheckSquare,
  ClipboardCheck,
  FolderKanban,
  LayoutDashboard,
  ShieldCheck,
  UserCircle,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "../../hooks/useAuth";

const NAV_BY_ROLE = {
  admin: [
    { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { to: "/employees", label: "User Management", icon: Users },
    { to: "/team", label: "Team Directory", icon: Building2 },
    { to: "/projects", label: "All Projects", icon: FolderKanban },
    { to: "/project-approvals", label: "Project Approvals", icon: ClipboardCheck },
    { to: "/tasks", label: "All Tasks", icon: CheckSquare },
    { to: "/leaves", label: "Leave Management", icon: CalendarCheck2 },
    { to: "/reports", label: "Reports", icon: BarChart3 },
    { to: "/activity-logs", label: "Activity History", icon: Activity },
    { to: "/profile", label: "My Profile", icon: UserCircle },
  ],
  manager: [
    { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { to: "/projects", label: "My Projects", icon: FolderKanban },
    { to: "/employees", label: "Team Members", icon: Users },
    { to: "/tasks", label: "Tasks", icon: CheckSquare },
    { to: "/leaves", label: "Leave Requests", icon: CalendarCheck2 },
    { to: "/leaves/apply", label: "Apply Leave", icon: CalendarPlus },
    { to: "/leaves/my", label: "My Leave Requests", icon: CalendarCheck2 },
    { to: "/activity-logs", label: "Activity History", icon: Activity },
    { to: "/profile", label: "My Profile", icon: UserCircle },
  ],
  employee: [
    { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { to: "/projects", label: "My Projects", icon: FolderKanban },
    { to: "/tasks", label: "My Tasks", icon: CheckSquare },
    { to: "/leaves/apply", label: "Apply Leave", icon: CalendarPlus },
    { to: "/leaves", label: "My Leave Requests", icon: CalendarCheck2 },
    { to: "/profile", label: "My Profile", icon: UserCircle },
  ],
};

export function Sidebar({ isOpen, onClose }) {
  const { role } = useAuth();
  const visibleItems = NAV_BY_ROLE[role] || NAV_BY_ROLE.employee;

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 backdrop-blur-[1px] lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Primary Sidebar"
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform duration-200 ease-out lg:static lg:translate-x-0 ${
          isOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-semibold tracking-tight text-slate-900">
                ATS Portal
              </p>
              <p className="text-[11px] font-medium text-slate-500">
                Workforce &amp; Projects
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
            aria-label="Close navigation menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === "/leaves"}
                onClick={onClose}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                    isActive
                      ? "bg-indigo-50 text-indigo-700"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 px-4 py-3">
          <p className="text-xs text-slate-400">ATS Portal · v2.0</p>
        </div>
      </aside>
    </>
  );
}
