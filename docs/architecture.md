# System Architecture: Employee & Project Management Portal

## 1. Three-Tier Architecture Overview

The application is structured into three logically and physically separated tiers running on **localhost** during Phase 1 development:

```text
┌─────────────────────────────────────────────────────────────────────────┐
│ Tier 1: Presentation Layer (http://localhost:5173)                      │
│ React.js (JS) · Vite · Tailwind CSS · AuthContext · API Service Client  │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    │ HTTPS / HTTP + JSON (REST /api/v1)
                                    │ Authorization: Bearer <JWT Access Token>
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ Tier 2: Application Layer (http://localhost:8000)                       │
│ FastAPI · Pydantic v2 · RBAC Dependencies · Services · Repositories     │
│ Synchronous SQLAlchemy 2.0 ORM                                          │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    │ TCP / psycopg (SQL over localhost:5432)
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ Tier 3: Data Layer (localhost:5432)                                     │
│ PostgreSQL · Alembic Migrations                                         │
│ Tables: users, projects, project_members, tasks, activity_logs,         │
│         refresh_tokens                                                  │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Layer Responsibilities

### Tier 1 — Presentation Layer (`frontend/`)
- **Routing & Guards:** `ProtectedRoute` verifies authentication state; role-specific layouts and route guards render views tailored to `Admin`, `Manager`, and `Employee`.
- **State & Context:** `context/` manages global authentication state and user profile; `hooks/` provides reusable data-fetching and pagination hooks.
- **API Communication (`services/`):** Centralized HTTP client attaches `Authorization: Bearer <access_token>` headers and intercepts `401 Unauthorized` responses to trigger a single-flight `/api/v1/auth/refresh` call before retrying.

### Tier 2 — Application Layer (`backend/app/`)
- **API Routers (`api/v1/`):** Thin HTTP controllers responsible for request parsing (Pydantic schemas), dependency injection (`get_current_user`, `require_roles`), and HTTP status mapping.
- **Core & Security (`core/`):** Environment configuration (`pydantic-settings`), JWT encoding/decoding, password hashing, and RBAC dependencies.
- **Services (`services/`):** Encapsulates business rules (e.g., project progress calculation, manager ownership checks, activity log emission, token revocation).
- **Repositories (`repositories/`):** Encapsulates synchronous SQLAlchemy 2.0 queries, pagination, and filtering.
- **Models & Schemas (`models/`, `schemas/`):** Strict separation between database ORM models and API request/response DTOs.

### Tier 3 — Data Layer (`PostgreSQL` + `backend/alembic/`)
- **Persistence:** Stores relational entities with foreign keys, unique constraints (`project_members`), and composite indexes (`tasks(project_id, status, is_deleted)`).
- **Schema Evolution:** Managed exclusively through versioned Alembic migrations.

---

## 3. Application Communication Flow

### A. Authentication & Token Refresh Flow
1. User submits credentials on `LoginPage` (`POST /api/v1/auth/login`).
2. FastAPI `auth` service verifies password hash against `users.password_hash` and checks `is_active == True`.
3. Backend returns a short-lived **JWT access token** and a **refresh token** (stored as a SHA-256 hash in `refresh_tokens`), and writes a `LOGIN_SUCCESS` record to `activity_logs`.
4. Subsequent API requests include `Authorization: Bearer <access_token>`.
5. When the access token expires (`401`), the frontend client calls `POST /api/v1/auth/refresh` with the refresh token; the backend validates the hash, checks `revoked_at IS NULL` and `expires_at > now()`, and issues a fresh access token.
6. On logout (`POST /api/v1/auth/logout`), the refresh token is marked revoked in PostgreSQL.

### B. Authorized Mutation & Audit Flow (Example: Task Status Update)
1. Employee triggers status change in `MyTasksPage` (`PATCH /api/v1/tasks/{id}/status`).
2. `get_current_user` dependency validates the JWT signature, expiry, and `user.is_active`.
3. `task` service loads the task via `task_repository` and verifies object-level authorization (`task.assignee_id == current_user.id` for Employees, or `project.manager_id == current_user.id` for Managers, or `Admin`).
4. Service updates `tasks.status`, writes an immutable entry to `activity_logs`, commits the synchronous SQLAlchemy transaction, and returns the updated Pydantic response schema.

### C. Project Progress Aggregation Flow
1. Client requests `GET /api/v1/projects/{id}` or `GET /api/v1/dashboard/summary`.
2. Backend queries active tasks (`is_deleted = False`) grouped by status for the project(s) in scope.
3. Progress is computed dynamically:
   $$\text{Progress} = \begin{cases} 0\% & \text{if Total Active Tasks} = 0 \\ \frac{\text{Completed Tasks}}{\text{Total Active Tasks}} \times 100 & \text{otherwise} \end{cases}$$

---

## 4. Environment & Deployment Boundaries (Phase 1)

- **Localhost Only:** Frontend (`http://localhost:5173`), Backend (`http://localhost:8000`), and PostgreSQL (`localhost:5432`) communicate strictly over loopback interfaces.
- **Deferred Infrastructure:** Docker, Terraform, GitHub Actions, and AWS resources are excluded from Phase 1 and will be layered on top of this configuration-driven architecture after supervisor approval.
