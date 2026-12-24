import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import { ToastProvider } from "./context/ToastContext";
import { AppLayout } from "./layouts/AppLayout";
import { ProtectedRoute } from "./routes/ProtectedRoute";
import { RoleGuard } from "./routes/RoleGuard";
import { LoginPage } from "./pages/auth/LoginPage";
import { ForbiddenPage } from "./pages/common/ForbiddenPage";
import { NotFoundPage } from "./pages/common/NotFoundPage";
import { DashboardPage } from "./pages/dashboard/DashboardPage";
import { ReportsPage } from "./pages/dashboard/ReportsPage";
import { EmployeesPage } from "./pages/employees/EmployeesPage";
import { TeamDirectoryPage } from "./pages/employees/TeamDirectoryPage";
import { ApplyLeavePage } from "./pages/leaves/ApplyLeavePage";
import { LeavesPage } from "./pages/leaves/LeavesPage";
import { ActivityLogsPage } from "./pages/logs/ActivityLogsPage";
import { ProfilePage } from "./pages/profile/ProfilePage";
import { ProjectApprovalsPage } from "./pages/projects/ProjectApprovalsPage";
import { ProjectDetailPage } from "./pages/projects/ProjectDetailPage";
import { ProjectsPage } from "./pages/projects/ProjectsPage";
import { TasksPage } from "./pages/tasks/TasksPage";

export function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/forbidden" element={<ForbiddenPage />} />

          <Route element={<ProtectedRoute />}>
            <Route element={<AppLayout />}>
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="/dashboard" element={<DashboardPage />} />

              <Route element={<RoleGuard allowedRoles={["admin"]} />}>
                <Route path="/team" element={<TeamDirectoryPage />} />
                <Route path="/project-approvals" element={<ProjectApprovalsPage />} />
                <Route path="/reports" element={<ReportsPage />} />
              </Route>

              <Route element={<RoleGuard allowedRoles={["admin", "manager"]} />}>
                <Route path="/employees" element={<EmployeesPage />} />
                <Route path="/activity-logs" element={<ActivityLogsPage />} />
              </Route>

              <Route path="/projects" element={<ProjectsPage />} />
              <Route path="/projects/:id" element={<ProjectDetailPage />} />
              <Route path="/tasks" element={<TasksPage />} />
              <Route path="/leaves" element={<LeavesPage />} />
              <Route path="/leaves/my" element={<LeavesPage initialScope="my" />} />
              <Route path="/leaves/apply" element={<ApplyLeavePage />} />
              <Route path="/profile" element={<ProfilePage />} />
            </Route>
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
    </ToastProvider>
  );
}

export default App;
