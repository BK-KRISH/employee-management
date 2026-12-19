# Finalized Requirement Analysis: Cloud-Based Employee & Project Management Portal

## 1. Architecture & Scope Summary

The portal follows a strict **three-tier architecture** running on **localhost only** for Phase 1:

| Tier | Technology | Scope & Decisions |
| :--- | :--- | :--- |
| **Presentation Layer** | React.js (JavaScript), HTML5, CSS3, Tailwind CSS, Vite | SPA with role-aware routing, JWT access/refresh lifecycle handling, and responsive UI |
| **Application Layer** | Python, FastAPI, Pydantic, **Synchronous SQLAlchemy 2.0**, JWT | REST API (`/api/v1`), RBAC enforcement, business logic, CLI admin seed command |
| **Data Layer** | PostgreSQL, Alembic | Relational persistence, versioned migrations, six core tables |

**Strict Restrictions:** Localhost execution only. No AWS, Docker, Terraform, GitHub Actions, or CI/CD configurations until supervisor approval.

---

## 2. Finalized Functional Requirements

| ID | Module | Finalized Requirement |
| :--- | :--- | :--- |
| **FR-01** | Authentication & Token Lifecycle | Users log in with email and password. Backend issues a short-lived JWT access token and a revocable, hashed refresh token persisted in PostgreSQL. Logout revokes the active refresh token. |
| **FR-02** | Initial Admin Bootstrap | A secure backend CLI seed command creates the initial Admin account using runtime/prompted or environment-supplied credentials (never hardcoded in source code). |
| **FR-03** | Role-Based Access Control (RBAC) | Every protected endpoint enforces role permissions (`Admin`, `Manager`, `Employee`) and resource-level ownership/membership checks. |
| **FR-04** | Admin Dashboard | Displays organization-wide KPIs: total active employees, project counts by status, overdue tasks, and recent system activity logs. |
| **FR-05** | Employee Management | Admins can create, view, update, activate/deactivate employee accounts, and assign roles (`Admin`, `Manager`, `Employee`). Deactivation immediately blocks token usage and revokes refresh tokens. |
| **FR-06** | Employee Directory Visibility | Managers can view the **active** employee directory (`is_active = True`) to assign staff to projects they manage. |
| **FR-07** | Project Management | Admins can manage all projects. Managers can create projects and view/edit/archive **only** projects they manage (`manager_id == current_user.id`); they cannot access or modify projects belonging to other managers. |
| **FR-08** | Project Team Allocation | Admins (any project) and Managers (managed projects only) can add/remove active employees in `project_members`. |
| **FR-09** | Task Management & Assignment | Admins (any project) and Managers (managed projects only) can create, update, soft-delete, and assign tasks. Each task has **one primary employee assignee** (`assignee_id`). |
| **FR-10** | Task Status Workflow | Assignees can transition their assigned tasks across `todo` -> `in_progress` -> `in_review` -> `done`. Admins and the project's Manager can transition any task in scope. |
| **FR-11** | Project Progress Tracking | Calculated dynamically from non-deleted (active) tasks: `Progress = (Completed Tasks / Total Active Tasks) × 100`. If `Total Active Tasks == 0`, progress is `0%`. |
| **FR-12** | Employee Profile | All authenticated users can view their own profile, update permitted personal fields (e.g., phone, full name), and change their password. |
| **FR-13** | Activity Logs | Append-only audit trail capturing authentication events, user/role changes, project/task mutations, and status transitions with actor, timestamp, entity metadata, and IP address. |

---

## 3. Final Role Permission Matrix

| Capability / Resource | Admin | Manager | Employee |
| :--- | :---: | :---: | :---: |
| **Login / Refresh / Logout** | Yes | Yes | Yes |
| **View & Edit Own Profile / Change Password** | Yes | Yes | Yes |
| **View Admin Dashboard (Org-Wide KPIs)** | Yes | No *(Managed Scope)* | No *(Personal Scope)* |
| **Create / Update / Deactivate Employees** | Yes | No | No |
| **Assign / Modify User Roles** | Yes | No | No |
| **View Active Employee Directory** | Full Directory (Active & Inactive) | Active Employees Only | Basic Directory (Read-Only) |
| **Create Projects** | Yes | Yes | No |
| **View / Edit / Archive Projects** | All Projects | Managed Projects Only | Assigned Projects (Read-Only) |
| **Assign / Remove Project Members** | All Projects | Managed Projects Only | No |
| **Create / Edit / Soft-Delete Tasks** | All Projects | Managed Projects Only | No |
| **Assign Primary Task Assignee** | All Projects | Managed Projects Only | No |
| **Update Task Status** | All Tasks | Managed Project Tasks | Assigned Tasks Only |
| **View Project Progress Metrics** | All Projects | Managed Projects Only | Assigned Projects Only |
| **View Activity Logs** | Full System Logs | Managed Project Logs | Own Activity Only |

---

## 4. Final Database Entities & Relationships

Using **Synchronous SQLAlchemy 2.0** with PostgreSQL and Alembic migrations across six core entities:

1. **`users`**
   - `id` (UUID, PK), `email` (String, unique, indexed), `password_hash` (String), `full_name` (String), `role` (Enum: `admin`, `manager`, `employee`), `department` (String, nullable), `job_title` (String, nullable), `phone` (String, nullable), `is_active` (Boolean, default `True`), `created_at`, `updated_at`.
2. **`projects`**
   - `id` (UUID, PK), `name` (String), `description` (Text, nullable), `status` (Enum: `planning`, `active`, `on_hold`, `completed`, `archived`), `start_date` (Date, nullable), `end_date` (Date, nullable), `manager_id` (UUID, FK -> `users.id`), `created_by` (UUID, FK -> `users.id`), `is_deleted` (Boolean, default `False`), `created_at`, `updated_at`.
3. **`project_members`**
   - `id` (UUID, PK), `project_id` (UUID, FK -> `projects.id`), `user_id` (UUID, FK -> `users.id`), `joined_at` (DateTime).
   - Unique constraint: `uq_project_member (project_id, user_id)`.
4. **`tasks`**
   - `id` (UUID, PK), `project_id` (UUID, FK -> `projects.id`), `title` (String), `description` (Text, nullable), `status` (Enum: `todo`, `in_progress`, `in_review`, `done`), `priority` (Enum: `low`, `medium`, `high`, `critical`), `due_date` (Date, nullable), `assignee_id` (UUID, FK -> `users.id`, nullable — single primary assignee), `created_by` (UUID, FK -> `users.id`), `is_deleted` (Boolean, default `False`), `created_at`, `updated_at`.
   - Composite index: `(project_id, status, is_deleted)` for fast progress calculation.
5. **`activity_logs`**
   - `id` (UUID, PK), `actor_id` (UUID, FK -> `users.id`, nullable), `action` (String), `entity_type` (String), `entity_id` (UUID, nullable), `details` (JSONB, nullable), `ip_address` (String, nullable), `created_at` (DateTime, indexed).
6. **`refresh_tokens`**
   - `id` (UUID, PK), `user_id` (UUID, FK -> `users.id`), `token_hash` (String, unique, indexed), `expires_at` (DateTime), `revoked_at` (DateTime, nullable), `created_at` (DateTime).

### Relationships Summary
- `users` 1:N `projects` (`manager_id`, `created_by`)
- `users` M:N `projects` via `project_members`
- `projects` 1:N `tasks` (`project_id`)
- `users` 1:N `tasks` (`assignee_id`, `created_by`)
- `users` 1:N `activity_logs` (`actor_id`)
- `users` 1:N `refresh_tokens` (`user_id`)

---

## 5. Final API Endpoint Plan

Base path: `/api/v1`

### Authentication (`/api/v1/auth`)
| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/auth/login` | Public | Validate credentials; return JWT access token + refresh token |
| `POST` | `/auth/refresh` | Public (Refresh Token) | Verify hashed refresh token, rotate/issue new access token |
| `POST` | `/auth/logout` | Authenticated | Revoke current refresh token in `refresh_tokens` |
| `GET` | `/auth/me` | Authenticated | Return authenticated user's profile and role |

### Employees (`/api/v1/employees`)
| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/employees` | Admin, Manager, Employee | Paginated directory (Managers see `is_active=True` only; Admins see all) |
| `POST` | `/employees` | Admin | Create new employee account |
| `GET` | `/employees/{id}` | Admin, Manager (active), Self | Retrieve employee record |
| `PATCH` | `/employees/{id}` | Admin, Self (restricted fields) | Update employee details or own profile |
| `PATCH` | `/employees/{id}/status` | Admin | Activate/deactivate employee and revoke active refresh tokens |
| `PATCH` | `/employees/me/password` | Authenticated | Change own password |

### Projects (`/api/v1/projects`)
| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/projects` | Authenticated | List projects (Admin: all; Manager: `manager_id == me`; Employee: member projects) |
| `POST` | `/projects` | Admin, Manager | Create project (for Manager, `manager_id` defaults to self) |
| `GET` | `/projects/{id}` | Admin, Project Manager, Member | Get project details + computed `progress_percentage` |
| `PATCH` | `/projects/{id}` | Admin, Project Manager | Update project metadata or status |
| `DELETE` | `/projects/{id}` | Admin, Project Manager | Soft-delete (`is_deleted = True`) project |
| `POST` | `/projects/{id}/members` | Admin, Project Manager | Assign active employee to project |
| `DELETE` | `/projects/{id}/members/{user_id}` | Admin, Project Manager | Remove employee from project |

### Tasks (`/api/v1/projects/{project_id}/tasks` & `/api/v1/tasks`)
| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/projects/{project_id}/tasks` | Admin, Project Manager, Member | List active tasks in project (filterable by status, priority, assignee) |
| `POST` | `/projects/{project_id}/tasks` | Admin, Project Manager | Create task with optional single `assignee_id` |
| `GET` | `/tasks/my` | Authenticated | List active tasks assigned to current user |
| `GET` | `/tasks/{id}` | Admin, Project Manager, Member | Get task details |
| `PATCH` | `/tasks/{id}` | Admin, Project Manager | Update task metadata and primary assignee |
| `PATCH` | `/tasks/{id}/status` | Admin, Project Manager, Assignee | Transition task status (`todo` / `in_progress` / `in_review` / `done`) |
| `DELETE` | `/tasks/{id}` | Admin, Project Manager | Soft-delete task (`is_deleted = True`) |

### Dashboard & Activity Logs (`/api/v1/dashboard`, `/api/v1/logs`)
| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/dashboard/summary` | Authenticated | Role-scoped KPIs and project progress summaries |
| `GET` | `/logs` | Authenticated | Paginated, filterable activity logs (Admin: all; Manager: managed projects; Employee: self) |

---

## 6. Final Security Decisions

1. **JWT & Refresh Token Architecture:** Short-lived JWT access tokens (15–30 minutes) paired with SHA-256 hashed, revocable refresh tokens stored in `refresh_tokens`.
2. **Initial Admin Provisioning:** Dedicated backend CLI seed command reading credentials from prompt or environment variables—never hardcoded.
3. **Object-Level Authorization (IDOR Prevention):** Manager endpoints verify `project.manager_id == current_user.id`; Employee task status updates verify `task.assignee_id == current_user.id`.
4. **Password Security:** Hashed with `bcrypt` or `argon2`; plaintext passwords never stored or logged.
5. **Deactivation Enforcement:** `get_current_user` rejects `is_active == False` on every request.
6. **Localhost CORS & Validation:** CORS restricted to `http://localhost:5173`; strict Pydantic v2 validation and parameterized SQLAlchemy 2.0 queries.
7. **Immutable Audit Trail:** `activity_logs` is append-only.

---

## 7. Out-of-Scope Features (Initial Release)

- **Task Comments:** Threaded discussions or comments on tasks.
- **File Attachments:** Uploading, storing, or previewing files on projects or tasks.
- **Notifications:** In-app notification center, real-time WebSocket alerts, and email notifications.
- **Multi-Assignee Tasks:** Assigning multiple employees to a single task.
- **Cloud & DevOps Automation:** AWS deployment, Docker/Docker Compose, Terraform, and GitHub Actions CI/CD pipelines.
