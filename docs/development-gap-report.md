# Development Gap Analysis Report

**Project:** Cloud-Based Employee and Project Management Portal with DevOps Automation  
**Scope Evaluated:** Phase 1 (Localhost Three-Tier Application: React + Vite + Tailwind CSS / FastAPI + SQLAlchemy 2.0 / PostgreSQL + Alembic)  
**Reference Documents:** [docs/requirements-analysis.md](requirements-analysis.md), [docs/architecture.md](architecture.md)

---

## 1. Requirements Coverage Matrix

| ID | Requirement | Status | Evidence |
| :--- | :--- | :---: | :--- |
| **FR-01** | Authentication & Token Lifecycle (`HttpOnly` refresh cookie + short-lived JWT access token + rotation + logout) | **Complete** | `backend/app/services/auth_service.py`, `backend/app/api/v1/endpoints/auth.py`, `frontend/src/services/apiClient.js`, `frontend/src/context/AuthContext.jsx` |
| **FR-02** | Initial Admin Bootstrap (CLI seed command, no hardcoded credentials, atomic transaction) | **Complete** | `backend/app/cli.py` (`seed-admin`), `backend/tests/test_cli.py` |
| **FR-03** | Role-Based Access Control (`Admin`, `Manager`, `Employee`) & object-level checks | **Partial** | `backend/app/core/dependencies.py`, `ProjectService`, `TaskService`, `UserService` enforce RBAC; **Gap:** `ActivityLogService.list_logs()` does not scope `Manager` logs to managed projects |
| **FR-04** | Role-Scoped Dashboards (Admin org KPIs, Manager owned KPIs, Employee personal KPIs) | **Partial** | `backend/app/services/dashboard_service.py`, `frontend/src/pages/dashboard/DashboardPage.jsx`; **Gap:** Admin dashboard omits "recent system activity logs" widget (deferred when Activity Logs were separated) |
| **FR-05** | Employee Management (Admin create, view, update, activate/deactivate, role assignment) | **Complete** | `backend/app/api/v1/endpoints/employees.py`, `frontend/src/pages/employees/EmployeesPage.jsx`, `EmployeeFormModal.jsx` |
| **FR-06** | Employee Directory Visibility (Managers see active employees; Employees read-only basic directory) | **Partial** | `UserService.list_employees()` restricts Managers to `is_active=True`; **Gap:** Frontend `/employees` blocks `Employee` role via `RoleGuard` (acceptable if intentional, or differs from "Basic Directory (Read-Only)" in matrix) |
| **FR-07** | Project Management (Admin all; Manager owned only; soft delete) | **Complete** | `backend/app/services/project_service.py`, `backend/app/api/v1/endpoints/projects.py`, `ProjectsPage.jsx`, `ProjectDetailPage.jsx` |
| **FR-08** | Project Team Allocation (active employees only, unique `(project_id, user_id)`) | **Complete** | `ProjectMemberRepository`, `ProjectService.add_member()`, `remove_member()`, `list_members()`, `ProjectDetailPage.jsx` |
| **FR-09** | Task Management & Single Primary Assignee | **Complete** | `TaskService`, `backend/app/api/v1/endpoints/tasks.py`, `TasksPage.jsx`, `TaskFormModal.jsx` |
| **FR-10** | Task Status Workflow (`todo → in_progress → in_review → done`) | **Complete** | `TaskService._ALLOWED_TRANSITIONS`, `PATCH /tasks/{id}/status`, `TasksPage.jsx`, `TaskDetailModal.jsx` |
| **FR-11** | Dynamic Project Progress Calculation (`(completed / total active) * 100`, `0%` if 0 tasks) | **Complete** | `ProjectService.calculate_progress()`, `TaskRepository.get_task_counts_for_project()`, `ProjectsPage.jsx`, `ProjectDetailPage.jsx` |
| **FR-12** | Employee Profile & Password Change | **Complete** | `UserService.update_employee()`, `change_password()`, `frontend/src/pages/profile/ProfilePage.jsx` |
| **FR-13** | Append-Only Activity Logs | **Partial** | `ActivityLogRepository`, `ActivityLogService`, `GET /api/v1/logs`, `ActivityLogsPage.jsx`; **Gap:** Manager log scoping and `ProjectDetailPage` / `DashboardPage` integration |

---

## 2. Missing Functionality Grouped by Module

### Authentication & Security
- **Live Chrome Browser E2E Verification:** Automated `TestClient` integration tests cover cookie flags, rotation, and CSRF `Origin` checks, but live Chrome DevTools verification was blocked because Chrome remote debugging was not enabled on the host.

### Employees Module
- **Department Filter UI:** Backend `GET /api/v1/employees` supports `?department=...`, which is not exposed in `EmployeesPage.jsx`.
- **Pagination UI:** `EmployeesPage.jsx` fetches `limit: 100, offset: 0` without page navigation controls.

### Projects Module
- **Pagination UI:** `ProjectsPage.jsx` fetches `limit: 100, offset: 0` without page navigation controls.
- **Unresolved `manager` / `assignee` / `actor` Eager Loading Check:** `ProjectResponse.manager`, `TaskResponse.assignee`, and `ActivityLogResponse.actor` rely on SQLAlchemy relationship loading; if `SessionLocal` closes or queries scale, explicit `selectinload`/`joinedload` in repositories improves N+1 query performance.

### Tasks Module
- **Pagination UI:** `TasksPage.jsx` fetches `limit: 100, offset: 0` without page navigation controls.
- **Multi-Project Fetch Efficiency:** When Admin/Manager views "All projects" in `TasksPage.jsx`, the frontend issues `N` parallel `GET /projects/{id}/tasks` calls (one per project) because there is no `GET /api/v1/tasks` endpoint for Admin/Manager.

### Dashboard & Analytics
- **Recent Activity Feed on Admin Dashboard:** FR-04 mentions recent system activity logs on the Admin Dashboard; currently `DashboardPage.jsx` omits it (accessible via `/activity-logs`).

### Activity Logs
- **Manager Scoping:** Backend `ActivityLogService.list_logs()` does not restrict Manager queries to managed projects/self—it currently returns all logs unless `actor_id` is passed.

### Testing & Documentation
- **Frontend Automated Tests:** No frontend test runner (`vitest`, `@testing-library/react`) or component tests exist in `frontend/`.
- **Legacy Placeholder File:** `frontend/src/pages/dashboard/ModulePlaceholderPage.jsx` is no longer referenced in `App.jsx` and can be removed during cleanup.

---

## 3. Backend / API Gaps

| Priority | Gap | Details |
| :---: | :--- | :--- |
| **High** | **Manager Activity Log Scoping** | `ActivityLogService.list_logs()` (`backend/app/services/activity_log_service.py`) only overrides `actor_id` for `UserRole.EMPLOYEE`. Managers can currently view organization-wide logs (including Admin events and other managers' projects). |
| **Medium** | **Eager Loading on Nested Summaries** | Repositories (`ProjectRepository`, `TaskRepository`, `ActivityLogRepository`) do not explicitly use `selectinload()` for `manager`, `assignee`, and `actor`, causing extra lazy-load queries per row during Pydantic serialization. |
| **Low** | **Cross-Project Task Listing Endpoint** | `GET /api/v1/tasks` (for Admin/Manager across all authorized projects) does not exist, forcing the frontend to fan out per-project requests in `TasksPage.jsx` and `DashboardPage.jsx`. |
| **Low** | **Backend Refresh Token Cleanup Job** | `RefreshTokenRepository.delete_expired()` is implemented and tested, but no CLI command or scheduled cleanup invokes it in production/local runs. |

---

## 4. Frontend / UI Gaps

| Priority | Gap | Details |
| :---: | :--- | :--- |
| **Medium** | **Pagination Controls on Employees, Projects, Tasks** | Only `ActivityLogsPage.jsx` has server-backed Previous/Next pagination. `EmployeesPage`, `ProjectsPage`, and `TasksPage` hardcode `limit: 100, offset: 0`. |
| **Medium** | **No Frontend Unit / Component Tests** | `frontend/package.json` has no `test` script (`vitest` / `@testing-library/react` not installed). |
| **Low** | **Department Filter in `EmployeesPage.jsx`** | Backend supports `?department=`, but the UI only filters by search, role, and status. |
| **Low** | **Admin Dashboard Recent Activity Widget** | `DashboardPage.jsx` does not embed a compact "Recent Activity" card for Admin users (available on `/activity-logs`). |
| **Low** | **Unused Placeholder Component** | `frontend/src/pages/dashboard/ModulePlaceholderPage.jsx` is unused after all routes were implemented. |

---

## 5. Database / Schema Gaps

- **Core Schema:** All 6 required tables (`users`, `projects`, `project_members`, `tasks`, `activity_logs`, `refresh_tokens`), enums, foreign keys, unique constraints, and composite indexes are implemented and migrated (`57ce2034505e_initial_schema.py`).
- **Missing / Deferred (Out of Phase 1 Scope):** No gaps in Phase 1 tables. (`notifications`, `task_comments`, and `attachments` are explicitly out of scope per `docs/requirements-analysis.md` Section 7.)

---

## 6. Security and RBAC Gaps

| Severity | Finding | Current Behavior vs. Requirement |
| :---: | :--- | :--- |
| **High** | **Manager Activity Log Over-Exposure** | `ActivityLogService.list_logs()` allows `UserRole.MANAGER` to query all system logs rather than scoping to their managed projects and own actions (`docs/requirements-analysis.md` Section 3). |
| **Medium** | **Password Change Keeps Current Access Token Alive** | `UserService.change_password()` revokes all refresh tokens, which is strong, but the user's short-lived (up to 15 min) access token remains valid until expiry (standard stateless JWT trade-off). |
| **Low** | **Cookie `Secure=False` Default** | Correct for `localhost` HTTP development, but `REFRESH_COOKIE_SECURE=true` must be enforced in production environment configuration before any cloud deployment. |
| **Info** | **No Duplication / Conflicting Implementations Found** | Auth, RBAC, soft deletes, Argon2id hashing, and `HttpOnly` refresh cookies are implemented consistently across backend and frontend without conflicting patterns. |

---

## 7. Recommended Implementation Sequence

1. **Security Fix (High):** Scope `ActivityLogService.list_logs()` for `UserRole.MANAGER` so Managers see only logs related to their owned projects and their own actions.
2. **Backend Query Optimization (Medium):** Add `selectinload` for `Project.manager`, `Task.assignee`, and `ActivityLog.actor` in repositories to eliminate N+1 queries.
3. **Frontend Pagination & Cleanup (Medium):** Add Previous/Next pagination to `EmployeesPage`, `ProjectsPage`, and `TasksPage`, add the `department` filter on `EmployeesPage`, and remove unused `ModulePlaceholderPage.jsx`.
4. **Admin Dashboard Recent Activity (Low):** Add a compact "Recent System Activity" card on `DashboardPage.jsx` for Admin users using `activityLogService.list({ limit: 5 })`.
5. **Automated Frontend Tests & Live Safari QA (Medium):** Add Vitest component/smoke tests for critical flows and execute consolidated manual QA in Safari.

---

## 8. Final List of Remaining Development Tasks (Pre-DevOps)

1. Restrict `ActivityLogService.list_logs()` for `Manager` role and add unit/API tests in `test_services.py` / `test_api.py`.
2. Add `selectinload()` in `ProjectRepository`, `TaskRepository`, and `ActivityLogRepository`.
3. Add pagination controls to `EmployeesPage.jsx`, `ProjectsPage.jsx`, and `TasksPage.jsx` (+ department filter on `EmployeesPage.jsx`).
4. Add Recent Activity summary card to Admin view in `DashboardPage.jsx`.
5. Remove unused `frontend/src/pages/dashboard/ModulePlaceholderPage.jsx`.
6. Optionally add `vitest` frontend unit tests and a `cleanup-tokens` CLI subcommand in `backend/app/cli.py`.
7. Complete consolidated manual QA in Safari before moving to Phase 2 (Docker / Terraform / CI/CD / AWS).
