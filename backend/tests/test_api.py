"""API integration tests using FastAPI TestClient and SQLite in-memory."""

import os
import unittest
import uuid

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import get_settings
from app.core.dependencies import get_db
from app.db.base import Base
import app.models  # noqa: F401
from app.main import app
from app.models.user import User, UserRole
from app.repositories import UserRepository
from app.services.auth_service import hash_password


class TestAPIIntegration(unittest.TestCase):
    """End-to-end HTTP integration tests for /api/v1 endpoints."""

    @classmethod
    def setUpClass(cls) -> None:
        os.environ["JWT_SECRET_KEY"] = "integration-test-jwt-secret-key-32-chars"
        get_settings.cache_clear()

    def setUp(self) -> None:
        self.engine = create_engine(
            "sqlite:///:memory:",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )

        @event.listens_for(self.engine, "connect")
        def _enable_sqlite_fks(dbapi_conn, _conn_record) -> None:
            cursor = dbapi_conn.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

        Base.metadata.create_all(self.engine)
        self.SessionLocal = sessionmaker(
            bind=self.engine,
            autocommit=False,
            autoflush=False,
            expire_on_commit=False,
        )

        def _override_get_db():
            db: Session = self.SessionLocal()
            try:
                yield db
            finally:
                db.close()

        app.dependency_overrides[get_db] = _override_get_db
        self.client = TestClient(app)

        with self.SessionLocal() as db:
            repo = UserRepository(db)
            self.admin = repo.create(
                email="admin@portal.com",
                password_hash=hash_password("AdminPass123!"),
                full_name="System Admin",
                role=UserRole.ADMIN,
            )
            self.mgr1 = repo.create(
                email="mgr1@portal.com",
                password_hash=hash_password("MgrPass123!"),
                full_name="Manager One",
                role=UserRole.MANAGER,
            )
            self.mgr2 = repo.create(
                email="mgr2@portal.com",
                password_hash=hash_password("MgrPass123!"),
                full_name="Manager Two",
                role=UserRole.MANAGER,
            )
            self.mgr3 = repo.create(
                email="mgr3@portal.com",
                password_hash=hash_password("MgrPass123!"),
                full_name="Manager Three",
                role=UserRole.MANAGER,
            )
            self.emp1 = repo.create(
                email="emp1@portal.com",
                password_hash=hash_password("EmpPass123!"),
                full_name="Employee One",
                role=UserRole.EMPLOYEE,
            )
            self.inactive_user = repo.create(
                email="inactive@portal.com",
                password_hash=hash_password("EmpPass123!"),
                full_name="Inactive User",
                role=UserRole.EMPLOYEE,
                is_active=False,
            )

    def tearDown(self) -> None:
        app.dependency_overrides.clear()
        Base.metadata.drop_all(self.engine)
        self.engine.dispose()

    def _login(self, email: str, password: str) -> dict[str, str]:
        resp = self.client.post(
            "/api/v1/auth/login",
            json={"email": email, "password": password},
        )
        self.assertEqual(resp.status_code, 200, resp.text)
        return resp.json()

    def _auth_headers(self, access_token: str) -> dict[str, str]:
        return {"Authorization": f"Bearer {access_token}"}

    def test_docs_openapi_and_health_endpoints(self) -> None:
        self.assertEqual(self.client.get("/health").status_code, 200)
        self.assertEqual(self.client.get("/api/v1/health").status_code, 200)
        self.assertEqual(self.client.get("/docs").status_code, 200)

        openapi_paths = set(self.client.get("/openapi.json").json()["paths"].keys())
        expected = {
            "/api/v1/auth/login",
            "/api/v1/auth/refresh",
            "/api/v1/auth/logout",
            "/api/v1/auth/me",
            "/api/v1/employees",
            "/api/v1/employees/me/password",
            "/api/v1/projects",
            "/api/v1/tasks/my",
            "/api/v1/dashboard/summary",
            "/api/v1/logs",
        }
        self.assertTrue(expected.issubset(openapi_paths))

    def test_auth_login_me_refresh_logout_and_invalid_tokens(self) -> None:
        # Missing/invalid JWT
        self.assertEqual(self.client.get("/api/v1/auth/me").status_code, 401)
        self.assertEqual(
            self.client.get(
                "/api/v1/auth/me",
                headers=self._auth_headers("invalid.jwt.token"),
            ).status_code,
            401,
        )

        # Invalid credentials & inactive user
        self.assertEqual(
            self.client.post(
                "/api/v1/auth/login",
                json={"email": "emp1@portal.com", "password": "wrong"},
            ).status_code,
            401,
        )
        self.assertEqual(
            self.client.post(
                "/api/v1/auth/login",
                json={"email": "inactive@portal.com", "password": "EmpPass123!"},
            ).status_code,
            401,
        )

        # Valid login + /auth/me + HttpOnly cookie flags
        login_resp = self.client.post(
            "/api/v1/auth/login",
            json={"email": "emp1@portal.com", "password": "EmpPass123!"},
            headers={"Origin": "http://localhost:5173"},
        )
        self.assertEqual(login_resp.status_code, 200)
        tokens = login_resp.json()
        self.assertNotIn("refresh_token", tokens)
        self.assertIn("access_token", tokens)
        self.assertEqual(
            login_resp.headers.get("access-control-allow-origin"),
            "http://localhost:5173",
        )
        self.assertEqual(
            login_resp.headers.get("access-control-allow-credentials"),
            "true",
        )

        set_cookie_header = login_resp.headers.get("set-cookie", "")
        self.assertIn("refresh_token=", set_cookie_header)
        self.assertIn("HttpOnly", set_cookie_header)
        self.assertIn("SameSite=lax", set_cookie_header)
        self.assertIn("Path=/api/v1/auth", set_cookie_header)
        initial_cookie = login_resp.cookies.get("refresh_token")
        self.assertIsNotNone(initial_cookie)

        me_resp = self.client.get(
            "/api/v1/auth/me",
            headers=self._auth_headers(tokens["access_token"]),
        )
        self.assertEqual(me_resp.status_code, 200)
        self.assertEqual(me_resp.json()["email"], "emp1@portal.com")
        self.assertNotIn("password_hash", me_resp.json())

        # CSRF origin rejection on cookie-authenticated refresh & logout (missing and mismatched)
        self.assertEqual(
            self.client.post("/api/v1/auth/refresh").status_code,
            403,
        )
        self.assertEqual(
            self.client.post("/api/v1/auth/logout").status_code,
            403,
        )
        self.assertEqual(
            self.client.post(
                "/api/v1/auth/login",
                json={"email": "emp1@portal.com", "password": "EmpPass123!"},
                headers={"Origin": "https://evil.example"},
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.post(
                "/api/v1/auth/refresh",
                headers={"Origin": "https://evil.example"},
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.post(
                "/api/v1/auth/logout",
                headers={"Origin": "https://evil.example"},
            ).status_code,
            403,
        )

        # Refresh rotation using HttpOnly cookie
        refresh_resp = self.client.post(
            "/api/v1/auth/refresh",
            headers={"Origin": "http://localhost:5173"},
        )
        self.assertEqual(refresh_resp.status_code, 200)
        new_tokens = refresh_resp.json()
        self.assertNotIn("refresh_token", new_tokens)
        rotated_cookie = refresh_resp.cookies.get("refresh_token")
        self.assertIsNotNone(rotated_cookie)
        self.assertNotEqual(initial_cookie, rotated_cookie)

        # Reusing old refresh token cookie must fail
        self.client.cookies.set("refresh_token", initial_cookie, path="/api/v1/auth")
        self.assertEqual(
            self.client.post(
                "/api/v1/auth/refresh",
                headers={"Origin": "http://localhost:5173"},
            ).status_code,
            401,
        )

        # Missing cookie must fail on refresh
        self.client.cookies.clear()
        self.assertEqual(
            self.client.post(
                "/api/v1/auth/refresh",
                headers={"Origin": "http://localhost:5173"},
            ).status_code,
            401,
        )

        # Logout with rotated cookie revokes token and clears cookie
        self.client.cookies.set("refresh_token", rotated_cookie, path="/api/v1/auth")
        logout_resp = self.client.post(
            "/api/v1/auth/logout",
            headers={
                **self._auth_headers(new_tokens["access_token"]),
                "Origin": "http://localhost:5173",
            },
        )
        self.assertEqual(logout_resp.status_code, 200)
        self.assertIn("Max-Age=0", logout_resp.headers.get("set-cookie", ""))

        # Reusing revoked cookie fails
        self.client.cookies.set("refresh_token", rotated_cookie, path="/api/v1/auth")
        self.assertEqual(
            self.client.post(
                "/api/v1/auth/refresh",
                headers={"Origin": "http://localhost:5173"},
            ).status_code,
            401,
        )

        # Logout with missing cookie succeeds safely
        self.client.cookies.clear()
        self.assertEqual(
            self.client.post(
                "/api/v1/auth/logout",
                headers={"Origin": "http://localhost:5173"},
            ).status_code,
            200,
        )

    def test_employee_management_and_rbac(self) -> None:
        admin_tok = self._login("admin@portal.com", "AdminPass123!")["access_token"]
        emp_tok = self._login("emp1@portal.com", "EmpPass123!")["access_token"]

        # Employee cannot create employee
        self.assertEqual(
            self.client.post(
                "/api/v1/employees",
                json={
                    "email": "new@portal.com",
                    "password": "Password123!",
                    "full_name": "New Hire",
                },
                headers=self._auth_headers(emp_tok),
            ).status_code,
            403,
        )

        # Admin creates employee (201) and duplicate fails (409)
        create_resp = self.client.post(
            "/api/v1/employees",
            json={
                "email": "new@portal.com",
                "password": "Password123!",
                "full_name": "New Hire",
                "department": "Engineering",
            },
            headers=self._auth_headers(admin_tok),
        )
        self.assertEqual(create_resp.status_code, 201)
        new_id = create_resp.json()["id"]

        dup_resp = self.client.post(
            "/api/v1/employees",
            json={
                "email": "new@portal.com",
                "password": "Password123!",
                "full_name": "New Hire",
            },
            headers=self._auth_headers(admin_tok),
        )
        self.assertEqual(dup_resp.status_code, 409)

        # Employee updates own profile (200) but cannot escalate role (403)
        self.assertEqual(
            self.client.patch(
                f"/api/v1/employees/{self.emp1.id}",
                json={"phone": "+1-555-0100"},
                headers=self._auth_headers(emp_tok),
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/v1/employees/{self.emp1.id}",
                json={"role": "admin"},
                headers=self._auth_headers(emp_tok),
            ).status_code,
            403,
        )

        # Password change + deactivation
        new_tok = self._login("new@portal.com", "Password123!")["access_token"]
        self.assertEqual(
            self.client.patch(
                "/api/v1/employees/me/password",
                json={
                    "current_password": "Password123!",
                    "new_password": "NewPassword456!",
                },
                headers=self._auth_headers(new_tok),
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/v1/employees/{new_id}/status",
                json={"is_active": False},
                headers=self._auth_headers(admin_tok),
            ).status_code,
            200,
        )
        # Deactivated user's token is rejected immediately
        self.assertEqual(
            self.client.get(
                "/api/v1/auth/me",
                headers=self._auth_headers(new_tok),
            ).status_code,
            401,
        )

    def test_projects_tasks_dashboards_and_logs_flow(self) -> None:
        admin_tok = self._login("admin@portal.com", "AdminPass123!")["access_token"]
        mgr1_tok = self._login("mgr1@portal.com", "MgrPass123!")["access_token"]
        mgr2_tok = self._login("mgr2@portal.com", "MgrPass123!")["access_token"]
        mgr3_tok = self._login("mgr3@portal.com", "MgrPass123!")["access_token"]
        emp1_tok = self._login("emp1@portal.com", "EmpPass123!")["access_token"]

        # Manager 1 proposes project -> starts pending (cannot be created active)
        self.assertEqual(
            self.client.post(
                "/api/v1/projects",
                json={
                    "name": "Active Proposal Blocked",
                    "status": "active",
                    "backup_manager_id": str(self.mgr2.id),
                },
                headers=self._auth_headers(mgr1_tok),
            ).status_code,
            400,
        )

        proj_resp = self.client.post(
            "/api/v1/projects",
            json={
                "name": "ATS Portal",
                "status": "planning",
                "priority": "high",
                "backup_manager_id": str(self.mgr2.id),
            },
            headers=self._auth_headers(mgr1_tok),
        )
        self.assertEqual(proj_resp.status_code, 201)
        self.assertEqual(proj_resp.json()["approval_status"], "pending")
        proj_id = proj_resp.json()["id"]

        # Pending project appears in Admin /projects/pending and cannot become active yet
        pending_resp = self.client.get(
            "/api/v1/projects/pending",
            headers=self._auth_headers(admin_tok),
        )
        self.assertEqual(pending_resp.status_code, 200)
        self.assertEqual(pending_resp.json()["total"], 1)

        self.assertEqual(
            self.client.patch(
                f"/api/v1/projects/{proj_id}",
                json={"status": "active"},
                headers=self._auth_headers(mgr1_tok),
            ).status_code,
            400,
        )

        # Manager cannot approve own project (403)
        self.assertEqual(
            self.client.post(
                f"/api/v1/projects/{proj_id}/approve",
                headers=self._auth_headers(mgr1_tok),
            ).status_code,
            403,
        )

        # Admin approves proposal -> Manager can activate; Admin can view approval history
        approve_resp = self.client.post(
            f"/api/v1/projects/{proj_id}/approve",
            headers=self._auth_headers(admin_tok),
        )
        self.assertEqual(approve_resp.status_code, 200)
        self.assertEqual(approve_resp.json()["approval_status"], "approved")

        self.assertEqual(
            self.client.patch(
                f"/api/v1/projects/{proj_id}",
                json={"status": "active"},
                headers=self._auth_headers(mgr1_tok),
            ).status_code,
            200,
        )
        approvals_resp = self.client.get(
            f"/api/v1/projects/{proj_id}/approvals",
            headers=self._auth_headers(admin_tok),
        )
        self.assertEqual(approvals_resp.status_code, 200)
        self.assertEqual(len(approvals_resp.json()), 2)

        # Backup Manager (mgr2) can view; Unrelated Manager (mgr3) cannot view or modify
        self.assertEqual(
            self.client.get(
                f"/api/v1/projects/{proj_id}",
                headers=self._auth_headers(mgr2_tok),
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.get(
                f"/api/v1/projects/{proj_id}",
                headers=self._auth_headers(mgr3_tok),
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/v1/projects/{proj_id}",
                json={"name": "Unauthorized"},
                headers=self._auth_headers(mgr3_tok),
            ).status_code,
            403,
        )

        # Employee cannot view project before membership
        self.assertEqual(
            self.client.get(
                f"/api/v1/projects/{proj_id}",
                headers=self._auth_headers(emp1_tok),
            ).status_code,
            403,
        )

        # Add employee to project (201) and duplicate fails (409)
        self.assertEqual(
            self.client.post(
                f"/api/v1/projects/{proj_id}/members",
                json={"user_id": str(self.emp1.id)},
                headers=self._auth_headers(mgr1_tok),
            ).status_code,
            201,
        )
        self.assertEqual(
            self.client.post(
                f"/api/v1/projects/{proj_id}/members",
                json={"user_id": str(self.emp1.id)},
                headers=self._auth_headers(mgr1_tok),
            ).status_code,
            409,
        )

        # Employee can now see the project and its member list
        emp_projects = self.client.get(
            "/api/v1/projects",
            headers=self._auth_headers(emp1_tok),
        )
        self.assertEqual(emp_projects.status_code, 200)
        self.assertEqual(emp_projects.json()["total"], 1)

        members_resp = self.client.get(
            f"/api/v1/projects/{proj_id}/members",
            headers=self._auth_headers(mgr1_tok),
        )
        self.assertEqual(members_resp.status_code, 200)
        self.assertEqual(len(members_resp.json()), 1)

        # Manager 1 creates task assigned to emp1
        task_resp = self.client.post(
            f"/api/v1/projects/{proj_id}/tasks",
            json={
                "title": "Build REST API",
                "priority": "high",
                "assignee_id": str(self.emp1.id),
            },
            headers=self._auth_headers(mgr1_tok),
        )
        self.assertEqual(task_resp.status_code, 201)
        task_id = task_resp.json()["id"]

        # Employee cannot skip workflow todo -> done (400)
        self.assertEqual(
            self.client.patch(
                f"/api/v1/tasks/{task_id}/status",
                json={"status": "done"},
                headers=self._auth_headers(emp1_tok),
            ).status_code,
            400,
        )

        # Valid workflow todo -> in_progress -> in_review -> done
        for next_status in ("in_progress", "in_review", "done"):
            r = self.client.patch(
                f"/api/v1/tasks/{task_id}/status",
                json={"status": next_status},
                headers=self._auth_headers(emp1_tok),
            )
            self.assertEqual(r.status_code, 200)

        # Project progress is now 100.0%
        proj_detail = self.client.get(
            f"/api/v1/projects/{proj_id}",
            headers=self._auth_headers(emp1_tok),
        )
        self.assertEqual(proj_detail.json()["progress_percentage"], 100.0)

        # Reassignment API test: Manager 1 adds a second employee and reassigns task
        emp2 = self.client.post(
            "/api/v1/employees",
            json={
                "email": "emp2@portal.com",
                "password": "EmpPass123!",
                "full_name": "Employee Two",
            },
            headers=self._auth_headers(admin_tok),
        ).json()
        self.assertEqual(
            self.client.post(
                f"/api/v1/projects/{proj_id}/members",
                json={"user_id": emp2["id"]},
                headers=self._auth_headers(mgr1_tok),
            ).status_code,
            201,
        )
        self.assertEqual(
            self.client.post(
                f"/api/v1/tasks/{task_id}/reassign",
                json={"assignee_id": emp2["id"], "reason": "Coverage"},
                headers=self._auth_headers(emp1_tok),
            ).status_code,
            403,
        )
        reassign_resp = self.client.post(
            f"/api/v1/tasks/{task_id}/reassign",
            json={"assignee_id": emp2["id"], "reason": "Coverage"},
            headers=self._auth_headers(mgr2_tok),
        )
        self.assertEqual(reassign_resp.status_code, 200)
        self.assertEqual(reassign_resp.json()["assignee_id"], emp2["id"])
        self.assertEqual(reassign_resp.json()["status"], "done")

        hist_resp = self.client.get(
            f"/api/v1/tasks/{task_id}/assignments",
            headers=self._auth_headers(mgr1_tok),
        )
        self.assertEqual(hist_resp.status_code, 200)
        self.assertEqual(len(hist_resp.json()), 2)

        # My tasks endpoint (emp2 now owns the reassigned task)
        my_tasks = self.client.get(
            "/api/v1/tasks/my",
            headers=self._auth_headers(emp1_tok),
        )
        self.assertEqual(my_tasks.status_code, 200)
        self.assertEqual(my_tasks.json()["total"], 0)

        # Role-specific dashboard summaries
        self.assertEqual(
            self.client.get(
                "/api/v1/dashboard/summary",
                headers=self._auth_headers(admin_tok),
            ).json()["total_projects"],
            1,
        )
        self.assertEqual(
            self.client.get(
                "/api/v1/dashboard/summary",
                headers=self._auth_headers(mgr1_tok),
            ).json()["owned_projects"],
            1,
        )
        self.assertEqual(
            self.client.get(
                "/api/v1/dashboard/summary",
                headers=self._auth_headers(emp1_tok),
            ).json()["completed_tasks"],
            0,
        )

        # Activity logs (Admin sees all, Manager sees owned-project/own logs, Employee sees own)
        admin_logs = self.client.get(
            "/api/v1/logs",
            headers=self._auth_headers(admin_tok),
        )
        mgr1_logs = self.client.get(
            "/api/v1/logs",
            headers=self._auth_headers(mgr1_tok),
        )
        mgr3_logs = self.client.get(
            "/api/v1/logs",
            headers=self._auth_headers(mgr3_tok),
        )
        emp_logs = self.client.get(
            "/api/v1/logs",
            headers=self._auth_headers(emp1_tok),
        )
        self.assertEqual(admin_logs.status_code, 200)
        self.assertEqual(mgr1_logs.status_code, 200)
        self.assertEqual(mgr3_logs.status_code, 200)
        self.assertEqual(emp_logs.status_code, 200)
        self.assertGreater(admin_logs.json()["total"], mgr1_logs.json()["total"])
        self.assertGreater(mgr1_logs.json()["total"], emp_logs.json()["total"])
        mgr3_entity_ids = {item["entity_id"] for item in mgr3_logs.json()["items"]}
        self.assertNotIn(proj_id, mgr3_entity_ids)
        self.assertNotIn(task_id, mgr3_entity_ids)

        # 404 and 422 error handling
        self.assertEqual(
            self.client.get(
                f"/api/v1/projects/{uuid.uuid4()}",
                headers=self._auth_headers(admin_tok),
            ).status_code,
            404,
        )
        self.assertEqual(
            self.client.post(
                "/api/v1/auth/login",
                json={"email": "not-an-email", "password": ""},
            ).status_code,
            422,
        )

    def test_leave_management_api_flow(self) -> None:
        # Assign reporting manager for emp1 -> mgr1 and create emp2
        with self.SessionLocal() as db:
            repo = UserRepository(db)
            emp1 = repo.get_by_id(self.emp1.id)
            assert emp1 is not None
            emp1.reporting_manager_id = self.mgr1.id
            repo.create(
                email="emp2@portal.com",
                password_hash=hash_password("EmpPass123!"),
                full_name="Employee Two",
                role=UserRole.EMPLOYEE,
                commit=False,
            )
            db.commit()

        admin_tok = self._login("admin@portal.com", "AdminPass123!")["access_token"]
        mgr1_tok = self._login("mgr1@portal.com", "MgrPass123!")["access_token"]
        mgr2_tok = self._login("mgr2@portal.com", "MgrPass123!")["access_token"]
        emp1_tok = self._login("emp1@portal.com", "EmpPass123!")["access_token"]
        emp2_tok = self._login("emp2@portal.com", "EmpPass123!")["access_token"]

        # Invalid date range rejected (422)
        self.assertEqual(
            self.client.post(
                "/api/v1/leaves",
                json={
                    "start_date": "2026-10-10",
                    "end_date": "2026-10-05",
                    "reason": "Invalid dates",
                },
                headers=self._auth_headers(emp1_tok),
            ).status_code,
            422,
        )

        # Employee submits valid leave request
        create_resp = self.client.post(
            "/api/v1/leaves",
            json={
                "start_date": "2026-10-10",
                "end_date": "2026-10-14",
                "reason": "Family vacation",
            },
            headers=self._auth_headers(emp1_tok),
        )
        self.assertEqual(create_resp.status_code, 201)
        leave_id = create_resp.json()["id"]
        self.assertEqual(create_resp.json()["status"], "pending")

        # Employee lists own leaves; cannot access another employee's leave or all leaves
        my_resp = self.client.get("/api/v1/leaves/my", headers=self._auth_headers(emp1_tok))
        self.assertEqual(my_resp.status_code, 200)
        self.assertEqual(my_resp.json()["total"], 1)
        self.assertEqual(
            self.client.get(
                f"/api/v1/leaves/{leave_id}",
                headers=self._auth_headers(emp2_tok),
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.get("/api/v1/leaves", headers=self._auth_headers(emp1_tok)).status_code,
            403,
        )

        # Reporting manager sees team leave; unrelated manager sees none and cannot approve
        team_resp = self.client.get("/api/v1/leaves/team", headers=self._auth_headers(mgr1_tok))
        self.assertEqual(team_resp.status_code, 200)
        self.assertEqual(team_resp.json()["total"], 1)
        self.assertEqual(
            self.client.post(
                f"/api/v1/leaves/{leave_id}/approve",
                json={"review_comment": "Unauthorized"},
                headers=self._auth_headers(mgr2_tok),
            ).status_code,
            403,
        )

        # Create project + overlapping task for emp1 and check coverage-tasks
        proj_resp = self.client.post(
            "/api/v1/projects",
            json={
                "name": "Q4 Release",
                "status": "active",
                "manager_id": str(self.mgr1.id),
                "backup_manager_id": str(self.mgr2.id),
            },
            headers=self._auth_headers(admin_tok),
        )
        self.assertEqual(proj_resp.status_code, 201)
        proj_id = proj_resp.json()["id"]
        self.client.post(
            f"/api/v1/projects/{proj_id}/members",
            json={"user_id": str(self.emp1.id)},
            headers=self._auth_headers(mgr1_tok),
        )
        task_resp = self.client.post(
            f"/api/v1/projects/{proj_id}/tasks",
            json={
                "title": "Release Checklist",
                "due_date": "2026-10-12",
                "assignee_id": str(self.emp1.id),
            },
            headers=self._auth_headers(mgr1_tok),
        )
        self.assertEqual(task_resp.status_code, 201)
        task_id = task_resp.json()["id"]

        cov_resp = self.client.get(
            f"/api/v1/leaves/{leave_id}/coverage-tasks",
            headers=self._auth_headers(mgr1_tok),
        )
        self.assertEqual(cov_resp.status_code, 200)
        self.assertEqual(len(cov_resp.json()), 1)
        self.assertEqual(cov_resp.json()[0]["id"], task_id)
        self.assertEqual(cov_resp.json()[0]["project_name"], "Q4 Release")

        # Reporting manager approves leave; task remains assigned to emp1
        approve_resp = self.client.post(
            f"/api/v1/leaves/{leave_id}/approve",
            json={"review_comment": "Approved by manager"},
            headers=self._auth_headers(mgr1_tok),
        )
        self.assertEqual(approve_resp.status_code, 200)
        self.assertEqual(approve_resp.json()["status"], "approved")
        task_check = self.client.get(
            f"/api/v1/tasks/{task_id}",
            headers=self._auth_headers(mgr1_tok),
        )
        self.assertEqual(task_check.json()["assignee_id"], str(self.emp1.id))

        # Admin lists all leaves and overrides decision with reason
        all_resp = self.client.get("/api/v1/leaves", headers=self._auth_headers(admin_tok))
        self.assertEqual(all_resp.status_code, 200)
        self.assertEqual(all_resp.json()["total"], 1)

        override_resp = self.client.post(
            f"/api/v1/leaves/{leave_id}/override",
            json={"status": "rejected", "review_comment": "Release freeze conflict"},
            headers=self._auth_headers(admin_tok),
        )
        self.assertEqual(override_resp.status_code, 200)
        self.assertEqual(override_resp.json()["status"], "rejected")

        # Leave history records submit, approve, and override
        hist_resp = self.client.get(
            f"/api/v1/leaves/{leave_id}/history",
            headers=self._auth_headers(admin_tok),
        )
        self.assertEqual(hist_resp.status_code, 200)
        self.assertEqual(
            {item["action"] for item in hist_resp.json()},
            {"LEAVE_SUBMITTED", "LEAVE_APPROVED", "LEAVE_OVERRIDDEN"},
        )

        # Employee submits another leave and cancels it
        leave2_resp = self.client.post(
            "/api/v1/leaves",
            json={
                "start_date": "2026-11-01",
                "end_date": "2026-11-02",
                "reason": "Personal",
            },
            headers=self._auth_headers(emp1_tok),
        )
        leave2_id = leave2_resp.json()["id"]
        cancel_resp = self.client.post(
            f"/api/v1/leaves/{leave2_id}/cancel",
            headers=self._auth_headers(emp1_tok),
        )
        self.assertEqual(cancel_resp.status_code, 200)
        self.assertEqual(cancel_resp.json()["status"], "cancelled")

        # Manager submits personal leave; only Admin can approve; other Manager cannot see/review
        mgr_leave_resp = self.client.post(
            "/api/v1/leaves",
            json={
                "start_date": "2026-12-10",
                "end_date": "2026-12-12",
                "reason": "Manager conference travel",
            },
            headers=self._auth_headers(mgr1_tok),
        )
        self.assertEqual(mgr_leave_resp.status_code, 201)
        mgr_leave_id = mgr_leave_resp.json()["id"]

        mgr1_my = self.client.get("/api/v1/leaves/my", headers=self._auth_headers(mgr1_tok))
        self.assertEqual(mgr1_my.status_code, 200)
        self.assertEqual(mgr1_my.json()["total"], 1)

        mgr2_team = self.client.get("/api/v1/leaves/team", headers=self._auth_headers(mgr2_tok))
        self.assertEqual(mgr2_team.status_code, 200)
        self.assertEqual(mgr2_team.json()["total"], 0)
        self.assertEqual(
            self.client.post(
                f"/api/v1/leaves/{mgr_leave_id}/approve",
                json={"review_comment": "Unauthorized"},
                headers=self._auth_headers(mgr2_tok),
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.post(
                f"/api/v1/leaves/{mgr_leave_id}/approve",
                json={"review_comment": "Self approve"},
                headers=self._auth_headers(mgr1_tok),
            ).status_code,
            403,
        )
        admin_mgr_approve = self.client.post(
            f"/api/v1/leaves/{mgr_leave_id}/approve",
            json={"review_comment": "Admin approved manager leave"},
            headers=self._auth_headers(admin_tok),
        )
        self.assertEqual(admin_mgr_approve.status_code, 200)
        self.assertEqual(admin_mgr_approve.json()["status"], "approved")

        mgr_cancel = self.client.post(
            f"/api/v1/leaves/{mgr_leave_id}/cancel",
            headers=self._auth_headers(mgr1_tok),
        )
        self.assertEqual(mgr_cancel.status_code, 200)
        self.assertEqual(mgr_cancel.json()["status"], "cancelled")


if __name__ == "__main__":
    unittest.main()
