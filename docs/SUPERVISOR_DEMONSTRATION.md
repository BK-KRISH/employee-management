# Supervisor Demonstration Package — Cloud-Based Employee and Project Management Portal (ATS v2.0)

**Workspace:** `/Users/bkkrish007/Cloud-Based/employee-manegement`  
**Phase:** Phase 1 — Local Development & Verification  
**Baseline Commit:** `092b8e9` (`main`)

---

## 1. Executive Overview

The **Cloud-Based Employee and Project Management Portal** for Accent Techno Soft (ATS) is a three-tier internal workforce, project governance, task delegation, leave management, and audit-logging web application. Phase 1 runs exclusively on **localhost** using React + Vite, FastAPI, synchronous SQLAlchemy 2.0, PostgreSQL 16, and Alembic migrations, establishing a verified local baseline before Phase 2 containerization and cloud/DevOps automation.

---

## 2. Problem Statement & Project Objectives

Internal teams need centralized accountability across organizational roles (**Admin → Manager → Employee**) without losing visibility into project approvals, task ownership, or employee absences.

**Key Objectives Implemented in Phase 1:**
1. Centralize active employee accounts, roles, and reporting-manager relationships.
2. Enforce project governance: Manager-submitted proposals require Admin approval and distinct active Primary and Backup Managers.
3. Track project team allocation (`project_members`), task lifecycle (`todo` → `in_progress` → `in_review` → `done`), and dynamic completion percentages.
4. Provide auditable task reassignment (`TASK_REASSIGNED`) without losing prior assignment history.
5. Support employee leave applications, reporting-manager reviews, Admin overrides, and leave-coverage task visibility **without** automatic task reassignment.
6. Maintain an append-only, sanitized audit trail (`activity_logs`) and an Admin-only analytical Reports workspace with CSV export.

---

## 3. Technology Stack & Architecture

| Layer | Technologies |
| :--- | :--- |
| **Presentation Layer** | React 18 (JavaScript), React Router DOM 7, Tailwind CSS 4, Vite 6, Axios, Lucide React |
| **Application Layer** | Python 3.14, FastAPI, Pydantic v2, Synchronous SQLAlchemy 2.x, PyJWT, `pwdlib` (Argon2id) |
| **Data Layer** | PostgreSQL 16 (`ats_portal`), Alembic (`00eb971dc1e4 (head)`) |

### System Architecture Diagram

```mermaid
flowchart LR
    subgraph Client["Presentation Layer (localhost:5173)"]
        UI["React + Vite SPA\n(ProtectedRoute / RoleGuard)"]
        AuthCtx["AuthContext\n(In-Memory Access Token)"]
        Axios["Axios apiClient\n(withCredentials + Refresh Interceptor)"]
        UI --> AuthCtx --> Axios
    end

    subgraph API["Application Layer (localhost:8000)"]
        FastAPI["FastAPI App + CORS + Error Handlers"]
        Deps["Auth & RBAC Dependencies\n(get_current_user / require_roles)"]
        Services["Service Layer\n(Auth, User, Project, Task, Leave, Dashboard, ActivityLog)"]
        Repos["Repository Layer\n(SQLAlchemy 2.x Queries)"]
        FastAPI --> Deps --> Services --> Repos
    end

    subgraph Data["Data Layer (localhost:5432)"]
        ORM["SQLAlchemy ORM Models\n(7 Domain Tables)"]
        PG[("PostgreSQL 16\nats_portal")]
        Alembic["Alembic Migrations\n(00eb971dc1e4 head)"]
        ORM --> PG
        Alembic -. "manages schema" .-> PG
    end

    Axios -- "HTTP/JSON + HttpOnly Refresh Cookie\n(/api/v1/*)" --> FastAPI
    Repos -- "psycopg (sync)" --> ORM
```

---

## 4. Role Capabilities (Admin, Manager, Employee)

| Capability | Admin | Manager | Employee |
| :--- | :---: | :---: | :---: |
| **Dashboard (`/dashboard`)** | Organization-wide KPIs | Managed-project KPIs | Personal task/deadline KPIs |
| **User Management (`/employees`)** | Create, view, edit profile/role, activate/deactivate *(no `reporting_manager_id` edit or Admin password-reset UI/API)* | Read-only active directory (`Team Members`) | No access |
| **Team Directory (`/team`)** | Active org directory view | No access | No access |
| **Projects (`/projects`)** | Create (auto-approved), manage all | Propose (pending), manage approved Primary/Backup | View assigned projects only |
| **Project Approvals (`/project-approvals`)** | Approve / reject pending proposals + history | No access | No access |
| **Tasks (`/tasks`)** | Manage & reassign all tasks | Manage & reassign on approved owned projects | View assigned tasks & update status |
| **Leave Management (`/leaves`, `/leaves/apply`)** | View all, approve/reject, override with reason | View reporting-team leaves, approve/reject pending | Apply, view own, cancel eligible |
| **Reports (`/reports`)** | Analytical workspace + 4 CSV exports | No access (`/forbidden`) | No access (`/forbidden`) |
| **Activity History (`/activity-logs`)** | Organization-wide logs | Own + owned-project + reporting-team leave logs | No access (`/forbidden` in UI) |
| **My Profile (`/profile`)** | View/edit permitted profile & password | View/edit permitted profile & password | View/edit permitted profile & password |

---

## 5. Project Proposal & Approval Workflow

1. **Admin Creation**: Admin creates a project directly via `POST /api/v1/projects` with `approval_status = approved` (`ProjectService.create_project`).
2. **Manager Proposal**: Manager submits a proposal nominating themselves as Primary Manager and selecting a distinct active `Manager` as Backup Manager. The backend forces `approval_status = pending` and blocks `status = active` on pending proposals.
3. **Admin Review**: Admin reviews pending proposals in `/project-approvals` (`GET /api/v1/projects/pending`), approving (`POST /api/v1/projects/{id}/approve`) or rejecting with a mandatory reason (`POST /api/v1/projects/{id}/reject`).
4. **Governance Lock**: Managers cannot add members, create tasks, or reassign tasks on `pending` or `rejected` projects (`TaskService._ensure_project_manage_access`).

---

## 6. Task Assignment & Reassignment Workflow

1. **Assignment**: Tasks belong to a single project and may have one primary assignee (`assignee_id`), who must be an active `Employee` and a member of that project (`ProjectMember`).
2. **Progress Formula**: `Progress = (Completed Active Tasks / Total Active Tasks) × 100` (`0%` if no active tasks).
3. **Reassignment (`POST /api/v1/tasks/{task_id}/reassign`)**:
   - Allowed only for Admin, or the Primary/Backup Manager of an **approved** project.
   - Rejects inactive users, non-employees, non-members, and reassigning to the current assignee.
   - Preserves `task.status` and `task.due_date`.
   - Appends a `TASK_REASSIGNED` event to `activity_logs` recording `previous_assignee_id`, `new_assignee_id`, `project_id`, and optional `reason`.
   - Viewable in the task detail modal via `GET /api/v1/tasks/{task_id}/assignments`.

---

## 7. Leave Management Workflow

1. **Employee Application**: Submits `start_date`, `end_date` (`end_date >= start_date`), and `reason` via `POST /api/v1/leaves` (`status = pending`). Employees may cancel their own `pending` or `approved` requests (`POST /api/v1/leaves/{id}/cancel`), but cannot cancel `rejected` or `cancelled` requests.
2. **Manager Review**: Managers can view (`GET /api/v1/leaves/team`) and approve/reject **pending** requests only for employees where `User.reporting_manager_id == manager.id`. Managers cannot review their own leave requests.
3. **Admin Review & Override**: Admin can view all company requests (`GET /api/v1/leaves`), review pending requests (including employees with no reporting manager), and override `approved`/`rejected` decisions (`POST /api/v1/leaves/{id}/override`) with a mandatory reason. `LEAVE_OVERRIDDEN` logs preserve `previous_status`, `previous_reviewer_id`, `previous_review_comment`, and `previous_reviewed_at`.
4. **Leave Coverage (`GET /api/v1/leaves/{id}/coverage-tasks`)**: Shows active non-`done` tasks assigned to the employee overlapping `[start_date, end_date]`. **Approving or rejecting leave never automatically reassigns tasks**; reviewers manually trigger `TaskReassignModal` when coverage is needed.

---

## 8. Dashboard & Admin Reports

- **Dashboard (`/dashboard`)**: Role-scoped operational pulse (`AdminDashboardSummary`, `ManagerDashboardSummary`, `EmployeeDashboardSummary`), status distribution bars, and `ProjectProgressCard`.
- **Admin Reports (`/reports`)**: Separate Admin-only analytical workspace (`ReportsPage.jsx`) featuring:
  - **Filter Bar**: Project Approval Status, Operational Status, Primary Manager, and Reset Filters.
  - **Executive Summary**: Avg Project Completion %, Overdue Tasks (local calendar date), Task Completion Rate %, and Pending Project Approvals.
  - **Project Portfolio**: 12-column governance, manager, task-count, progress, and timeline table.
  - **Task Performance**: Workflow status & priority distributions + project-wise completion table.
  - **Team Workload**: All active employees (including `0`-task employees) aggregated by `assignee_id`.
  - **Overdue Analysis**: Non-done tasks past due date, sorted by `daysOverdue` descending.
  - **CSV Exports**: Filtered UTF-8 BOM CSV downloads (`ats-project-portfolio.csv`, `ats-task-performance.csv`, `ats-team-workload.csv`, `ats-overdue-analysis.csv`).

---

## 9. Database Design & Major Relationships

Seven application/domain tables (`8` total tables in PostgreSQL `ats_portal`, including `alembic_version` for Alembic migration metadata at `00eb971dc1e4 (head)`):
- **`users`**: UUID PK, unique `email`, `password_hash`, `role` (`admin`, `manager`, `employee`), self-referential `reporting_manager_id` → `users.id`, `is_active`.
- **`projects`**: `manager_id` → `users.id`, `backup_manager_id` → `users.id`, `created_by` → `users.id`, `approved_by` → `users.id`, `status`, `priority`, `approval_status`, `is_deleted`.
- **`project_members`**: `(project_id, user_id)` unique constraint joining `projects` and `users`.
- **`tasks`**: `project_id` → `projects.id`, `assignee_id` → `users.id`, `created_by` → `users.id`, `status`, `priority`, `start_date`, `due_date`, `is_deleted`.
- **`leave_requests`**: `employee_id` → `users.id`, `reviewer_id` → `users.id`, `start_date`, `end_date`, `reason`, `status`, `review_comment`, `reviewed_at`.
- **`activity_logs`**: `actor_id` → `users.id`, `action`, `entity_type`, `entity_id`, `details` (`JSONB`), `ip_address`, `created_at`.
- **`refresh_tokens`**: `user_id` → `users.id`, unique `token_hash`, `expires_at`, `revoked_at`.

---

## 10. Authentication, Security & RBAC

- **Passwords**: Hashed with Argon2id (`pwdlib.PasswordHash.recommended()`); `password_hash` is never serialized in API responses.
- **Tokens & Cookies**: Short-lived JWT access tokens (`15` min default) stored only in frontend JS memory (`apiClient.js`); cryptographically random refresh tokens stored as SHA-256 hashes in `refresh_tokens`, rotated on refresh, and delivered via `HttpOnly` (`SameSite=lax`, `Path=/api/v1/auth`) cookies.
- **CORS & CSRF**: Strict single-origin CORS (`http://localhost:5173`, `allow_credentials=True`) + `Origin`/`Referer` validation (`_verify_csrf_origin`) on cookie-authenticated auth endpoints.
- **RBAC & Audit Scrubbing**: Enforced server-side via `get_current_user`, `require_admin`, `require_manager_or_admin`, and service-layer ownership checks; `ActivityLogService._sanitize_details()` strips sensitive keys before persistence.

---

## 11. Local Environment & Startup Instructions

```bash
cd /Users/bkkrish007/Cloud-Based/employee-manegement
./start.sh
```
- **Frontend:** `http://localhost:5173`
- **Backend:** `http://localhost:8000`
- **Swagger API Docs:** `http://localhost:8000/docs`
- Press **`Ctrl+C`** in the terminal to stop both servers cleanly.

---

## 12. Existing Demonstration Data & Accounts

*(Never store or share passwords in documentation.)*

Current `ats_portal` state verified on `2026-12-24`:
- **Active Users (`7` total — `1` Admin, `3` Managers, `3` Employees)**:
  - **Admin (`1`)**: Organization administrator account.
  - **Managers (`3`)**:
    - Manager A: `test.manager@gmail.com` (`Test Manager`)
    - Manager B: `qa.manager.b@example.com` (`QA Manager B`)
    - Manager C: `nancy123@gmail.com` (`Nancy`)
  - **Employees (`3`)**: Includes Employee A (assigned `reporting_manager_id` → Manager A) and Employee B (`reporting_manager_id = NULL`).
- **Non-deleted Projects (`2`)**: `Cloud Automation` (`completed`, `approved`) and `ats1` (`planning`, `approved`, managed by Manager A).
- **Non-deleted Tasks (`1`)**: `in_review`, assigned.
- **Leave Requests**: `0` (ready for live leave-flow demonstration if desired, or keep read-only).

---

## 13. Supervisor Demonstration Script (15–20 Minutes)

> Use existing accounts and avoid modifying permanent records unless demonstrating a live workflow you intend to keep.

| Step | Time | Role | Route / Action | Expected Result & Business Rule Highlighted |
|---|---|---|---|---|
| 1 | 2 min | **Admin** | Login at `/login` → `/dashboard` | Redirects to Admin Dashboard; organization KPIs and status bars load; refresh token stored in `HttpOnly` cookie only. |
| 2 | 2 min | **Admin** | Open `/employees` & `/team` | Shows all active accounts, role/status filters, and Team Directory cards. |
| 3 | 3 min | **Manager A** → **Admin** | Manager proposes project on `/projects` (with Backup Manager) → Admin opens `/project-approvals` | Manager-created proposal starts `Pending Approval` (tasks/members locked); Admin approves/rejects with audit history. |
| 4 | 2 min | **Manager A** | Open `/projects/{id}` & `/tasks` on approved project `ats1` | Primary/Backup Manager manages approved project tasks; Admin-owned `Cloud Automation` is hidden. |
| 5 | 2 min | **Employee A** | Login → `/projects` & `/tasks` | Sees only assigned projects and tasks; can transition task status (`todo` → `in_progress`), cannot reassign or delete. |
| 6 | 3 min | **Employee A** → **Manager A** | `/leaves/apply` → Manager opens `/leaves` | Manager A sees reporting-team leave (`Employee A` only, not `Employee B`), inspects **Coverage Tasks**, and approves without auto-reassigning tasks. |
| 7 | 2 min | **Manager A** | Click **Reassign Task** in Leave Coverage or `/tasks` | Reassigns to an active project-member Employee; preserves status/due date and appends `TASK_REASSIGNED` to Assignment History. |
| 8 | 2 min | **Admin** | Open `/reports` | Shows Executive Summary, Project Portfolio, Task Performance, Team Workload, and Overdue Analysis; apply a filter and export a CSV. |
| 9 | 1 min | **Admin** | Open `/activity-logs` | Demonstrates role-scoped append-only audit trail (`PROJECT_APPROVED`, `TASK_REASSIGNED`, `LEAVE_*`) with sensitive keys scrubbed. |
| 10 | 1 min | **Admin** | Open `/profile` → **Sign out** | Shows profile/password-change validation and clean logout revoking the refresh cookie. |

---

## 14. Current Limitations & Deferred Features

- **Safari QA Coverage**:
  - Manager A Safari QA was **skipped** (setup/pre-flight only; interactive Safari checks not executed).
  - Employee Safari QA was **skipped**.
  - Admin Reports (`/reports`) Safari QA was **user-confirmed**, not independently verified by automated browser testing.
- **Admin User Management Gaps**:
  - No UI/API exists yet for Admin to assign or edit `reporting_manager_id` on employee accounts.
  - No UI/API exists yet for Admin to reset another user's password.
- **Frontend Automated Tests**: No frontend unit/component test runner (`vitest` / `jest`) is configured in `frontend/package.json` (verified via `vite build` + 54 backend `pytest` tests).
- **Deferred Phase 1 Features**: Persistent in-app notification center, task comments, and file attachments remain out of Phase 1 scope.
- **Deployment Scope**: Localhost-only; no cloud or container deployment configured yet.

---

## 15. Implemented Continuous Integration (Branch `v.2.0`)

Continuous Integration is implemented in `.github/workflows/ci.yml` (**`ATS v2.0 CI`**) for `push` and `pull_request` events targeting branch `v.2.0`, using least-privilege `contents: read` permissions and parallel independent jobs on `ubuntu-latest`:

- **`backend-ci` (`backend/`)**: Python `3.14`, `pip install -r requirements.txt`, `pip-audit -r requirements.txt`, `python -m compileall -q app tests`, and `pytest -v` (isolated SQLite in-memory test suites; no PostgreSQL service in CI).
- **`frontend-ci` (`frontend/`)**: Node.js `22`, `npm ci`, `npm audit --audit-level=high`, and `npm run build` (`vite build`).

Vulnerability findings at the configured thresholds fail the workflow. Note that Continuous Deployment (CD), Docker, AWS deployment, PostgreSQL CI integration tests, and frontend unit tests are not part of this workflow.

---

## 16. Future DevOps Roadmap (Remaining Phase 2 Items — Pending Supervisor Approval)

1. Containerize `frontend/` and `backend/` with multi-stage `Dockerfile`s and local `docker-compose.yml`.
2. Add optional code linting/formatting (`ruff`, `eslint`), coverage reporting, and locked backend dependencies (`requirements.lock`).
3. Provision AWS infrastructure (ECS/EC2, RDS PostgreSQL, Secrets Manager, ALB/HTTPS) via Terraform & Ansible, and add Continuous Deployment (CD).
4. Enable production HTTPS cookie flags (`REFRESH_COOKIE_SECURE=true`) and restricted production CORS origins.
