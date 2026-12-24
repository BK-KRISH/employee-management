"""Focused unit tests for the backend service layer using SQLite in-memory."""

from datetime import date, datetime, timedelta, timezone
import unittest

import jwt
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings
from app.core.exceptions import (
    AuthenticationError,
    AuthorizationError,
    BusinessValidationError,
    ConflictError,
)
from app.db.base import Base
import app.models  # noqa: F401
from app.models.leave_request import LeaveStatus
from app.models.project import ProjectApprovalStatus, ProjectPriority, ProjectStatus
from app.models.task import TaskPriority, TaskStatus
from app.models.user import User, UserRole
from app.repositories import RefreshTokenRepository, UserRepository
from app.schemas.leave_request import LeaveOverrideRequest, LeaveRequestCreate
from app.schemas.project import ProjectCreate, ProjectUpdate
from app.schemas.task import TaskCreate, TaskReassignRequest
from app.schemas.user import UserCreate, UserPasswordUpdate, UserUpdate
from app.services import (
    ActivityLogService,
    AuthService,
    DashboardService,
    LeaveRequestService,
    ProjectService,
    TaskService,
    UserService,
    hash_password,
    hash_refresh_token,
    verify_password,
)


class TestServices(unittest.TestCase):
    """Test authentication, RBAC, business rules, progress, logging, and dashboards."""

    def setUp(self) -> None:
        self.engine = create_engine("sqlite:///:memory:")

        @event.listens_for(self.engine, "connect")
        def _enable_sqlite_fks(dbapi_conn, _conn_record) -> None:
            cursor = dbapi_conn.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

        Base.metadata.create_all(self.engine)
        SessionLocal = sessionmaker(bind=self.engine, autocommit=False, autoflush=False)
        self.db: Session = SessionLocal()
        self.settings = Settings(
            jwt_secret_key="unit-test-secret-key-not-for-production-use-32chars",
            jwt_algorithm="HS256",
            access_token_expire_minutes=15,
            refresh_token_expire_days=7,
        )
        self.user_repo = UserRepository(self.db)
        self.admin = self._seed_user("admin@test.com", "Admin123!", UserRole.ADMIN, "Admin")
        self.mgr1 = self._seed_user("mgr1@test.com", "Mgr12345!", UserRole.MANAGER, "Manager 1")
        self.mgr2 = self._seed_user("mgr2@test.com", "Mgr12345!", UserRole.MANAGER, "Manager 2")
        self.mgr3 = self._seed_user("mgr3@test.com", "Mgr12345!", UserRole.MANAGER, "Manager 3")
        self.emp1 = self._seed_user("emp1@test.com", "Emp12345!", UserRole.EMPLOYEE, "Employee 1")
        self.emp2 = self._seed_user("emp2@test.com", "Emp12345!", UserRole.EMPLOYEE, "Employee 2")

    def tearDown(self) -> None:
        self.db.close()
        Base.metadata.drop_all(self.engine)
        self.engine.dispose()

    def _seed_user(
        self,
        email: str,
        password: str,
        role: UserRole,
        full_name: str,
        *,
        is_active: bool = True,
    ) -> User:
        return self.user_repo.create(
            email=email,
            password_hash=hash_password(password),
            full_name=full_name,
            role=role,
            is_active=is_active,
        )

    def test_password_hashing_and_verification(self) -> None:
        hashed = hash_password("SecurePass123!")
        self.assertNotEqual(hashed, "SecurePass123!")
        self.assertTrue(verify_password("SecurePass123!", hashed))
        self.assertFalse(verify_password("WrongPass!", hashed))

    def test_login_success_invalid_and_inactive_rejection(self) -> None:
        auth = AuthService(self.db, self.settings)
        tokens = auth.login("emp1@test.com", "Emp12345!", ip_address="127.0.0.1")
        self.assertEqual(tokens.token_type, "bearer")
        self.assertEqual(tokens.expires_in, 900)

        # Stored refresh token must be hashed, not raw
        token_repo = RefreshTokenRepository(self.db)
        self.assertIsNone(token_repo.get_by_token_hash(tokens.refresh_token))
        self.assertIsNotNone(
            token_repo.get_by_token_hash(hash_refresh_token(tokens.refresh_token))
        )

        with self.assertRaises(AuthenticationError):
            auth.login("emp1@test.com", "WrongPassword!")

        inactive = self._seed_user(
            "inactive@test.com",
            "Pass12345!",
            UserRole.EMPLOYEE,
            "Inactive",
            is_active=False,
        )
        with self.assertRaises(AuthenticationError):
            auth.login(inactive.email, "Pass12345!")

    def test_access_token_validation_and_expiry(self) -> None:
        auth = AuthService(self.db, self.settings)
        token, _ = auth.create_access_token(self.emp1)
        decoded_user = auth.decode_access_token(token)
        self.assertEqual(decoded_user.id, self.emp1.id)

        expired_payload = {
            "sub": str(self.emp1.id),
            "role": self.emp1.role.value,
            "type": "access",
            "exp": datetime.now(timezone.utc) - timedelta(minutes=5),
        }
        expired_token = jwt.encode(
            expired_payload,
            self.settings.jwt_secret_key,
            algorithm=self.settings.jwt_algorithm,
        )
        with self.assertRaises(AuthenticationError):
            auth.decode_access_token(expired_token)

    def test_refresh_token_rotation_and_revocation(self) -> None:
        auth = AuthService(self.db, self.settings)
        initial = auth.login("emp1@test.com", "Emp12345!")
        rotated = auth.refresh_tokens(initial.refresh_token)
        self.assertNotEqual(initial.refresh_token, rotated.refresh_token)

        # Reusing rotated (now revoked) refresh token must fail
        with self.assertRaises(AuthenticationError):
            auth.refresh_tokens(initial.refresh_token)

        # Logout revokes current refresh token
        auth.logout(rotated.refresh_token, actor=self.emp1)
        with self.assertRaises(AuthenticationError):
            auth.refresh_tokens(rotated.refresh_token)

    def test_user_permissions_and_password_change(self) -> None:
        user_svc = UserService(self.db)

        # Non-admin cannot create employee
        with self.assertRaises(AuthorizationError):
            user_svc.create_employee(
                self.mgr1,
                UserCreate(
                    email="new@test.com",
                    password="Password123!",
                    full_name="New User",
                ),
            )

        created = user_svc.create_employee(
            self.admin,
            UserCreate(
                email="new@test.com",
                password="Password123!",
                full_name="New User",
                role=UserRole.EMPLOYEE,
            ),
        )
        self.assertEqual(created.email, "new@test.com")

        # Employee cannot escalate own role
        with self.assertRaises(AuthorizationError):
            user_svc.update_employee(
                created,
                created.id,
                UserUpdate(role=UserRole.ADMIN),
            )

        # Password change verifies current password and revokes tokens
        auth = AuthService(self.db, self.settings)
        tokens = auth.login("new@test.com", "Password123!")
        user_svc.change_password(
            created,
            UserPasswordUpdate(
                current_password="Password123!",
                new_password="NewPassword456!",
            ),
        )
        with self.assertRaises(AuthenticationError):
            auth.refresh_tokens(tokens.refresh_token)

        # Admin deactivation revokes tokens and blocks login
        user_svc.set_employee_status(self.admin, created.id, False)
        with self.assertRaises(AuthenticationError):
            auth.login("new@test.com", "NewPassword456!")

    def test_manager_ownership_and_employee_project_visibility(self) -> None:
        proj_svc = ProjectService(self.db)
        p1 = proj_svc.create_project(
            self.mgr1,
            ProjectCreate(
                name="Mgr1 Project",
                status=ProjectStatus.PLANNING,
                backup_manager_id=self.mgr2.id,
            ),
        )
        self.assertEqual(p1.approval_status, ProjectApprovalStatus.PENDING)
        proj_svc.approve_project(self.admin, p1.id)

        # Unrelated Manager 3 cannot view, update, delete, or add members to Manager 1's project
        with self.assertRaises(AuthorizationError):
            proj_svc.get_project(self.mgr3, p1.id)
        with self.assertRaises(AuthorizationError):
            proj_svc.update_project(self.mgr3, p1.id, ProjectUpdate(name="Hijacked"))
        with self.assertRaises(AuthorizationError):
            proj_svc.add_member(self.mgr3, p1.id, self.emp1.id)

        # Designated Backup Manager 2 can view and manage approved project
        b_proj, _ = proj_svc.get_project(self.mgr2, p1.id)
        self.assertEqual(b_proj.id, p1.id)

        # Employee cannot see project before membership
        with self.assertRaises(AuthorizationError):
            proj_svc.get_project(self.emp1, p1.id)

        proj_svc.add_member(self.mgr1, p1.id, self.emp1.id)
        with self.assertRaises(ConflictError):
            proj_svc.add_member(self.mgr1, p1.id, self.emp1.id)

        emp_projects, emp_total = proj_svc.list_projects(self.emp1)
        self.assertEqual(emp_total, 1)
        self.assertEqual(emp_projects[0][0].id, p1.id)

        emp2_projects, emp2_total = proj_svc.list_projects(self.emp2)
        self.assertEqual(emp2_total, 0)

    def test_project_governance_and_approval_workflow(self) -> None:
        proj_svc = ProjectService(self.db)

        # Admin creates project directly -> approved
        admin_proj = proj_svc.create_project(
            self.admin,
            ProjectCreate(
                name="Admin Direct Project",
                status=ProjectStatus.ACTIVE,
                priority=ProjectPriority.HIGH,
                manager_id=self.mgr1.id,
                backup_manager_id=self.mgr2.id,
            ),
        )
        self.assertEqual(admin_proj.approval_status, ProjectApprovalStatus.APPROVED)
        self.assertEqual(admin_proj.approved_by, self.admin.id)

        # Primary and Backup Managers cannot be the same person
        with self.assertRaises(BusinessValidationError):
            proj_svc.create_project(
                self.mgr1,
                ProjectCreate(name="Same Mgr", backup_manager_id=self.mgr1.id),
            )

        # Admin cannot be assigned as Primary or Backup Manager
        with self.assertRaises(BusinessValidationError):
            proj_svc.create_project(
                self.admin,
                ProjectCreate(
                    name="Admin As Primary",
                    manager_id=self.admin.id,
                    backup_manager_id=self.mgr2.id,
                ),
            )
        with self.assertRaises(BusinessValidationError):
            proj_svc.create_project(
                self.admin,
                ProjectCreate(
                    name="Admin As Backup",
                    manager_id=self.mgr1.id,
                    backup_manager_id=self.admin.id,
                ),
            )
        with self.assertRaises(BusinessValidationError):
            proj_svc.create_project(
                self.admin,
                ProjectCreate(name="Missing Backup", manager_id=self.mgr1.id),
            )

        # Employee cannot be assigned as Backup Manager
        with self.assertRaises(BusinessValidationError):
            proj_svc.create_project(
                self.mgr1,
                ProjectCreate(name="Emp Backup", backup_manager_id=self.emp1.id),
            )

        # Manager proposal starts pending and cannot become active before approval
        proposal = proj_svc.create_project(
            self.mgr1,
            ProjectCreate(
                name="Mgr Proposal",
                status=ProjectStatus.PLANNING,
                backup_manager_id=self.mgr2.id,
            ),
        )
        self.assertEqual(proposal.approval_status, ProjectApprovalStatus.PENDING)
        with self.assertRaises(BusinessValidationError):
            proj_svc.update_project(self.mgr1, proposal.id, ProjectUpdate(status=ProjectStatus.ACTIVE))

        # Manager cannot approve their own project
        with self.assertRaises(AuthorizationError):
            proj_svc.approve_project(self.mgr1, proposal.id)

        # Admin approves -> now Manager can activate
        approved = proj_svc.approve_project(self.admin, proposal.id)
        self.assertEqual(approved.approval_status, ProjectApprovalStatus.APPROVED)
        activated = proj_svc.update_project(
            self.mgr1, proposal.id, ProjectUpdate(status=ProjectStatus.ACTIVE)
        )
        self.assertEqual(activated.status, ProjectStatus.ACTIVE)

        # Rejection workflow prevents activation
        proposal2 = proj_svc.create_project(
            self.mgr1,
            ProjectCreate(name="Rejectable", backup_manager_id=self.mgr2.id),
        )
        rejected = proj_svc.reject_project(self.admin, proposal2.id, "Incomplete budget")
        self.assertEqual(rejected.approval_status, ProjectApprovalStatus.REJECTED)
        self.assertEqual(rejected.rejection_reason, "Incomplete budget")
        with self.assertRaises(BusinessValidationError):
            proj_svc.update_project(self.admin, proposal2.id, ProjectUpdate(status=ProjectStatus.ACTIVE))

        history = proj_svc.get_approval_history(self.admin, proposal.id)
        self.assertEqual(len(history), 2)

    def test_task_assignment_permissions_and_project_progress(self) -> None:
        proj_svc = ProjectService(self.db)
        task_svc = TaskService(self.db)

        project = proj_svc.create_project(
            self.admin,
            ProjectCreate(
                name="Progress Project",
                status=ProjectStatus.ACTIVE,
                manager_id=self.mgr1.id,
                backup_manager_id=self.mgr2.id,
            ),
        )
        # Zero active tasks => 0%
        self.assertEqual(proj_svc.calculate_progress(project.id), 0.0)

        # Assigning non-member fails
        with self.assertRaises(BusinessValidationError):
            task_svc.create_task(
                self.mgr1,
                project.id,
                TaskCreate(title="Invalid Assignee", assignee_id=self.emp1.id),
            )

        proj_svc.add_member(self.mgr1, project.id, self.emp1.id)
        t1 = task_svc.create_task(
            self.mgr1,
            project.id,
            TaskCreate(title="Task 1", assignee_id=self.emp1.id, priority=TaskPriority.HIGH),
        )
        t2 = task_svc.create_task(
            self.mgr1,
            project.id,
            TaskCreate(title="Task 2", assignee_id=self.emp1.id),
        )
        t3 = task_svc.create_task(
            self.mgr1,
            project.id,
            TaskCreate(title="Task 3 (Deleted)", assignee_id=self.emp1.id),
        )
        task_svc.soft_delete_task(self.mgr1, t3.id)

        # Unassigned emp2 cannot update t1 status
        with self.assertRaises(AuthorizationError):
            task_svc.update_task_status(self.emp2, t1.id, TaskStatus.IN_PROGRESS)

        # Assigned emp1 follows workflow todo -> in_progress -> in_review -> done
        with self.assertRaises(BusinessValidationError):
            task_svc.update_task_status(self.emp1, t1.id, TaskStatus.DONE)

        task_svc.update_task_status(self.emp1, t1.id, TaskStatus.IN_PROGRESS)
        task_svc.update_task_status(self.emp1, t1.id, TaskStatus.IN_REVIEW)
        task_svc.update_task_status(self.emp1, t1.id, TaskStatus.DONE)

        # 1 completed out of 2 active tasks (t3 is soft-deleted) => 50.0%
        self.assertEqual(proj_svc.calculate_progress(project.id), 50.0)
        self.assertEqual(t2.status, TaskStatus.TODO)

    def test_task_reassignment_and_assignment_history(self) -> None:
        proj_svc = ProjectService(self.db)
        task_svc = TaskService(self.db)

        # Approved project owned by mgr1 with backup mgr2
        project = proj_svc.create_project(
            self.admin,
            ProjectCreate(
                name="Reassign Project",
                status=ProjectStatus.ACTIVE,
                manager_id=self.mgr1.id,
                backup_manager_id=self.mgr2.id,
            ),
        )
        proj_svc.add_member(self.mgr1, project.id, self.emp1.id)
        proj_svc.add_member(self.mgr1, project.id, self.emp2.id)
        inactive_emp = self._seed_user(
            "inactive.emp@test.com",
            "Emp12345!",
            UserRole.EMPLOYEE,
            "Inactive Emp",
            is_active=False,
        )
        non_member_emp = self._seed_user(
            "outsider@test.com",
            "Emp12345!",
            UserRole.EMPLOYEE,
            "Outsider Emp",
        )

        due = date.today() + timedelta(days=5)
        task = task_svc.create_task(
            self.mgr1,
            project.id,
            TaskCreate(
                title="Critical Task",
                assignee_id=self.emp1.id,
                due_date=due,
            ),
        )
        task_svc.update_task_status(self.emp1, task.id, TaskStatus.IN_PROGRESS)

        # Employee & unrelated Manager forbidden
        with self.assertRaises(AuthorizationError):
            task_svc.reassign_task(
                self.emp1,
                task.id,
                TaskReassignRequest(assignee_id=self.emp2.id),
            )
        with self.assertRaises(AuthorizationError):
            task_svc.reassign_task(
                self.mgr3,
                task.id,
                TaskReassignRequest(assignee_id=self.emp2.id),
            )

        # Same assignee, inactive assignee, non-member assignee rejected
        with self.assertRaises(BusinessValidationError):
            task_svc.reassign_task(
                self.mgr1,
                task.id,
                TaskReassignRequest(assignee_id=self.emp1.id),
            )
        with self.assertRaises(BusinessValidationError):
            task_svc.reassign_task(
                self.mgr1,
                task.id,
                TaskReassignRequest(assignee_id=inactive_emp.id),
            )
        with self.assertRaises(BusinessValidationError):
            task_svc.reassign_task(
                self.mgr1,
                task.id,
                TaskReassignRequest(assignee_id=non_member_emp.id),
            )

        # Primary Manager reassigns emp1 -> emp2 (preserves status and due_date)
        reassigned = task_svc.reassign_task(
            self.mgr1,
            task.id,
            TaskReassignRequest(assignee_id=self.emp2.id, reason="Employee on leave"),
        )
        self.assertEqual(reassigned.assignee_id, self.emp2.id)
        self.assertEqual(reassigned.status, TaskStatus.IN_PROGRESS)
        self.assertEqual(reassigned.due_date, due)

        # Backup Manager reassigns emp2 -> emp1
        reassigned2 = task_svc.reassign_task(
            self.mgr2,
            task.id,
            TaskReassignRequest(assignee_id=self.emp1.id, reason="Back from leave"),
        )
        self.assertEqual(reassigned2.assignee_id, self.emp1.id)

        # Admin reassigns emp1 -> emp2
        reassigned3 = task_svc.reassign_task(
            self.admin,
            task.id,
            TaskReassignRequest(assignee_id=self.emp2.id, reason="Admin handover"),
        )
        self.assertEqual(reassigned3.assignee_id, self.emp2.id)

        # Assignment history preserves all 3 reassignments + creation
        history = task_svc.get_assignment_history(self.mgr1, task.id)
        reassign_entries = [h for h in history if h.action == "TASK_REASSIGNED"]
        self.assertEqual(len(reassign_entries), 3)
        self.assertEqual(
            reassign_entries[-1].details,
            {
                "project_id": str(project.id),
                "previous_assignee_id": str(self.emp1.id),
                "new_assignee_id": str(self.emp2.id),
                "reason": "Employee on leave",
            },
        )

        # Pending project blocks Manager task creation/reassignment
        pending_proj = proj_svc.create_project(
            self.mgr1,
            ProjectCreate(name="Pending Gov", backup_manager_id=self.mgr2.id),
        )
        with self.assertRaises(BusinessValidationError):
            task_svc.create_task(
                self.mgr1,
                pending_proj.id,
                TaskCreate(title="Blocked Task"),
            )

    def test_activity_logging_sanitization_and_append_only(self) -> None:
        log_svc = ActivityLogService(self.db)
        entry = log_svc.log_event(
            actor_id=self.admin.id,
            action="TEST_EVENT",
            entity_type="user",
            details={
                "email": "a@b.com",
                "password": "secret",
                "refresh_token": "raw",
                "nested": {"jwt_secret_key": "nope", "safe": "ok"},
            },
        )
        self.assertEqual(entry.details, {"email": "a@b.com", "nested": {"safe": "ok"}})
        self.assertFalse(hasattr(log_svc, "update_log"))
        self.assertFalse(hasattr(log_svc, "delete_log"))

    def test_role_specific_dashboard_summaries(self) -> None:
        proj_svc = ProjectService(self.db)
        task_svc = TaskService(self.db)
        dash_svc = DashboardService(self.db)

        p1 = proj_svc.create_project(
            self.admin,
            ProjectCreate(
                name="Dash Project",
                status=ProjectStatus.ACTIVE,
                manager_id=self.mgr1.id,
                backup_manager_id=self.mgr2.id,
            ),
        )
        proj_svc.add_member(self.mgr1, p1.id, self.emp1.id)
        t1 = task_svc.create_task(
            self.mgr1,
            p1.id,
            TaskCreate(
                title="Overdue Task",
                assignee_id=self.emp1.id,
                due_date=date.today() - timedelta(days=2),
            ),
        )
        t2 = task_svc.create_task(
            self.mgr1,
            p1.id,
            TaskCreate(title="Done Task", assignee_id=self.emp1.id),
        )
        task_svc.update_task_status(self.mgr1, t2.id, TaskStatus.DONE)

        admin_summary = dash_svc.get_summary(self.admin)
        self.assertEqual(admin_summary.total_active_employees, 6)
        self.assertEqual(admin_summary.total_projects, 1)
        self.assertEqual(admin_summary.active_projects, 1)
        self.assertEqual(admin_summary.total_active_tasks, 2)
        self.assertEqual(admin_summary.completed_tasks, 1)

        mgr_summary = dash_svc.get_summary(self.mgr1)
        self.assertEqual(mgr_summary.owned_projects, 1)
        self.assertEqual(mgr_summary.pending_tasks, 1)
        self.assertEqual(mgr_summary.completed_tasks, 1)

        emp_summary = dash_svc.get_summary(self.emp1)
        self.assertEqual(emp_summary.assigned_tasks, 2)
        self.assertEqual(emp_summary.overdue_tasks, 1)
        self.assertEqual(emp_summary.completed_tasks, 1)
        self.assertEqual(emp_summary.member_projects, 1)
        self.assertEqual(t1.status, TaskStatus.TODO)

    def test_activity_log_role_scoping_and_filters(self) -> None:
        proj_svc = ProjectService(self.db)
        task_svc = TaskService(self.db)
        log_svc = ActivityLogService(self.db)

        # Admin event (unrelated to mgr1)
        admin_only_log = log_svc.log_event(
            actor_id=self.admin.id,
            action="USER_CREATED",
            entity_type="user",
            details={"email": "x@test.com"},
        )

        # Manager 1 project + Admin update on Mgr1's project + Employee task update on Mgr1's project
        p1 = proj_svc.create_project(
            self.mgr1,
            ProjectCreate(
                name="Mgr1 Owned",
                status=ProjectStatus.PLANNING,
                backup_manager_id=self.mgr3.id,
            ),
        )
        proj_svc.approve_project(self.admin, p1.id)
        proj_svc.add_member(self.mgr1, p1.id, self.emp1.id)
        proj_svc.update_project(self.admin, p1.id, ProjectUpdate(description="Admin note"))
        t1 = task_svc.create_task(
            self.mgr1,
            p1.id,
            TaskCreate(title="Mgr1 Task", assignee_id=self.emp1.id),
        )
        task_svc.update_task_status(self.emp1, t1.id, TaskStatus.IN_PROGRESS)

        # Manager 2 project & task (unrelated to mgr1)
        p2 = proj_svc.create_project(
            self.mgr2,
            ProjectCreate(
                name="Mgr2 Owned",
                status=ProjectStatus.PLANNING,
                backup_manager_id=self.mgr3.id,
            ),
        )
        proj_svc.approve_project(self.admin, p2.id)
        t2 = task_svc.create_task(
            self.mgr2,
            p2.id,
            TaskCreate(title="Mgr2 Task"),
        )

        # Manager 1 own auth log
        mgr1_own_log = log_svc.log_event(
            actor_id=self.mgr1.id,
            action="LOGIN_SUCCESS",
            entity_type="auth",
            entity_id=self.mgr1.id,
        )

        # Fail-closed check: unlinked system log (entity_id=None, actor=admin) must not leak to mgr1
        unlinked_log = log_svc.log_event(
            actor_id=self.admin.id,
            action="SYSTEM_CHECK",
            entity_type="project",
            entity_id=None,
        )

        # 1. Admin sees all logs
        admin_logs, admin_total = log_svc.list_logs(self.admin, limit=100)
        admin_ids = {entry.id for entry in admin_logs}
        self.assertIn(admin_only_log.id, admin_ids)
        self.assertIn(unlinked_log.id, admin_ids)
        self.assertGreaterEqual(admin_total, 9)

        # 2. Manager 1 sees own logs + p1 logs (even by Admin) + t1 logs (even by Emp1)
        #    and NEVER sees admin_only_log, unlinked_log, p2 logs, or t2 logs
        mgr1_logs, mgr1_total = log_svc.list_logs(self.mgr1, limit=100)
        mgr1_ids = {entry.id for entry in mgr1_logs}
        self.assertIn(mgr1_own_log.id, mgr1_ids)
        self.assertNotIn(admin_only_log.id, mgr1_ids)
        self.assertNotIn(unlinked_log.id, mgr1_ids)

        mgr1_entity_ids = {entry.entity_id for entry in mgr1_logs}
        self.assertIn(p1.id, mgr1_entity_ids)
        self.assertIn(t1.id, mgr1_entity_ids)
        self.assertNotIn(p2.id, mgr1_entity_ids)
        self.assertNotIn(t2.id, mgr1_entity_ids)

        # Verify Admin update on p1 and Employee update on t1 are both visible to mgr1
        mgr1_actions = {(entry.actor_id, entry.action, entry.entity_id) for entry in mgr1_logs}
        self.assertIn((self.admin.id, "PROJECT_UPDATED", p1.id), mgr1_actions)
        self.assertIn((self.emp1.id, "TASK_STATUS_UPDATED", t1.id), mgr1_actions)

        # 3. Employee 1 sees ONLY their own logs
        emp_logs, _ = log_svc.list_logs(self.emp1, limit=100)
        self.assertTrue(all(entry.actor_id == self.emp1.id for entry in emp_logs))
        self.assertEqual(len(emp_logs), 1)

        # 4. Filters and pagination still work within Manager 1 scope
        task_only, task_total = log_svc.list_logs(
            self.mgr1,
            entity_type="task",
            action="TASK_STATUS_UPDATED",
            limit=1,
            offset=0,
        )
        self.assertEqual(task_total, 1)
        self.assertEqual(len(task_only), 1)
        self.assertEqual(task_only[0].entity_id, t1.id)
        self.assertEqual(mgr1_total, len(mgr1_logs))

    def test_leave_management_workflow_rbac_override_and_coverage(self) -> None:
        # Configure reporting_manager_id: emp1 reports to mgr1; emp2 has no reporting manager
        self.emp1.reporting_manager_id = self.mgr1.id
        self.db.commit()
        self.db.refresh(self.emp1)

        leave_svc = LeaveRequestService(self.db)
        proj_svc = ProjectService(self.db)
        task_svc = TaskService(self.db)

        # Invalid date range rejected
        with self.assertRaises(ValueError):
            LeaveRequestCreate(
                start_date=date(2026, 7, 10),
                end_date=date(2026, 7, 5),
                reason="Family trip",
            )

        # Employee submits valid leave request
        leave1 = leave_svc.submit_leave_request(
            self.emp1,
            LeaveRequestCreate(
                start_date=date(2026, 7, 10),
                end_date=date(2026, 7, 15),
                reason="Annual vacation",
            ),
        )
        self.assertEqual(leave1.status, LeaveStatus.PENDING)
        self.assertEqual(leave1.employee_id, self.emp1.id)

        # Employee2 submits leave without reporting manager
        leave2 = leave_svc.submit_leave_request(
            self.emp2,
            LeaveRequestCreate(
                start_date=date(2026, 7, 20),
                end_date=date(2026, 7, 22),
                reason="Medical appointment",
            ),
        )

        # Employee can view only own requests and cannot access another employee's request
        emp1_list, emp1_total = leave_svc.list_my_leave_requests(self.emp1)
        self.assertEqual(emp1_total, 1)
        self.assertEqual(emp1_list[0].id, leave1.id)
        with self.assertRaises(AuthorizationError):
            leave_svc.get_leave_request(self.emp1, leave2.id)

        # Manager can view reporting-team requests (mgr1 sees emp1, not emp2)
        team_list, team_total = leave_svc.list_team_leave_requests(self.mgr1)
        self.assertEqual(team_total, 1)
        self.assertEqual(team_list[0].id, leave1.id)
        mgr2_team, mgr2_total = leave_svc.list_team_leave_requests(self.mgr2)
        self.assertEqual(mgr2_total, 0)
        self.assertEqual(mgr2_team, [])

        # Unrelated manager cannot review emp1's leave
        with self.assertRaises(AuthorizationError):
            leave_svc.review_leave_request(
                self.mgr2,
                leave1.id,
                decision=LeaveStatus.APPROVED,
            )

        # Manager cannot review own leave request
        mgr_leave = leave_svc.submit_leave_request(
            self.mgr1,
            LeaveRequestCreate(
                start_date=date(2026, 8, 1),
                end_date=date(2026, 8, 2),
                reason="Personal",
            ),
        )
        with self.assertRaises(AuthorizationError):
            leave_svc.review_leave_request(
                self.mgr1,
                mgr_leave.id,
                decision=LeaveStatus.APPROVED,
            )

        # Create project & overlapping/non-overlapping tasks for emp1
        proj = proj_svc.create_project(
            self.admin,
            ProjectCreate(
                name="Leave Coverage Project",
                status=ProjectStatus.ACTIVE,
                manager_id=self.mgr1.id,
                backup_manager_id=self.mgr2.id,
            ),
        )
        proj_svc.add_member(self.mgr1, proj.id, self.emp1.id)
        proj_svc.add_member(self.mgr1, proj.id, self.emp2.id)
        overlap_task = task_svc.create_task(
            self.mgr1,
            proj.id,
            TaskCreate(
                title="Overlapping Deliverable",
                due_date=date(2026, 7, 12),
                assignee_id=self.emp1.id,
            ),
        )
        outside_task = task_svc.create_task(
            self.mgr1,
            proj.id,
            TaskCreate(
                title="Later Deliverable",
                due_date=date(2026, 8, 20),
                assignee_id=self.emp1.id,
            ),
        )

        # Relevant tasks are identified for leave coverage
        coverage = leave_svc.get_coverage_tasks(self.mgr1, leave1.id)
        self.assertEqual([t.id for t in coverage], [overlap_task.id])
        self.assertNotIn(outside_task.id, [t.id for t in coverage])

        # Manager approves pending request; task assignee MUST NOT change automatically
        approved = leave_svc.review_leave_request(
            self.mgr1,
            leave1.id,
            decision=LeaveStatus.APPROVED,
            review_comment="Approved with coverage plan",
        )
        self.assertEqual(approved.status, LeaveStatus.APPROVED)
        self.assertEqual(approved.reviewer_id, self.mgr1.id)
        self.db.refresh(overlap_task)
        self.assertEqual(overlap_task.assignee_id, self.emp1.id)

        # Non-pending request cannot be reviewed again by Manager
        with self.assertRaises(BusinessValidationError):
            leave_svc.review_leave_request(
                self.mgr1,
                leave1.id,
                decision=LeaveStatus.REJECTED,
            )

        # Admin override preserves previous review history in activity log
        overridden = leave_svc.override_leave_request(
            self.admin,
            leave1.id,
            LeaveOverrideRequest(
                status=LeaveStatus.REJECTED,
                review_comment="Critical release window",
            ),
        )
        self.assertEqual(overridden.status, LeaveStatus.REJECTED)
        self.assertEqual(overridden.reviewer_id, self.admin.id)

        # Employee cannot cancel a rejected request or another employee's request
        with self.assertRaises(BusinessValidationError):
            leave_svc.cancel_leave_request(self.emp1, leave1.id)
        with self.assertRaises(AuthorizationError):
            leave_svc.cancel_leave_request(self.emp1, leave2.id)

        # Admin can view all requests and handle requests without a reporting manager
        all_leaves, all_total = leave_svc.list_all_leave_requests(self.admin)
        self.assertEqual(all_total, 3)
        self.assertEqual(len(all_leaves), 3)

        emp2_rejected = leave_svc.review_leave_request(
            self.admin,
            leave2.id,
            decision=LeaveStatus.REJECTED,
            review_comment="Handled by Admin",
        )
        self.assertEqual(emp2_rejected.status, LeaveStatus.REJECTED)

        # Employee can cancel own pending request, and cannot cancel twice
        leave3 = leave_svc.submit_leave_request(
            self.emp1,
            LeaveRequestCreate(
                start_date=date(2026, 9, 1),
                end_date=date(2026, 9, 2),
                reason="Errand",
            ),
        )
        cancelled = leave_svc.cancel_leave_request(self.emp1, leave3.id)
        self.assertEqual(cancelled.status, LeaveStatus.CANCELLED)
        with self.assertRaises(BusinessValidationError):
            leave_svc.cancel_leave_request(self.emp1, leave3.id)

        # Verify activity history for leave1 preserves submit, approve, and override with prior reviewer
        history = leave_svc.get_leave_history(self.admin, leave1.id)
        actions = [entry.action for entry in history]
        self.assertIn("LEAVE_SUBMITTED", actions)
        self.assertIn("LEAVE_APPROVED", actions)
        self.assertIn("LEAVE_OVERRIDDEN", actions)
        override_log = next(e for e in history if e.action == "LEAVE_OVERRIDDEN")
        self.assertEqual(override_log.details["previous_status"], "approved")
        self.assertEqual(override_log.details["previous_reviewer_id"], str(self.mgr1.id))
        self.assertEqual(
            override_log.details["previous_review_comment"],
            "Approved with coverage plan",
        )

    def test_manager_personal_leave_isolation_and_admin_review(self) -> None:
        # Even if mgr1 had reporting_manager_id=mgr2, mgr2 must NOT see or review mgr1's leave
        self.mgr1.reporting_manager_id = self.mgr2.id
        self.db.commit()
        self.db.refresh(self.mgr1)

        leave_svc = LeaveRequestService(self.db)

        # Manager submits personal leave
        mgr_leave = leave_svc.submit_leave_request(
            self.mgr1,
            LeaveRequestCreate(
                start_date=date(2026, 12, 1),
                end_date=date(2026, 12, 3),
                reason="Manager personal leave",
            ),
        )
        self.assertEqual(mgr_leave.status, LeaveStatus.PENDING)

        # Manager lists own personal leave
        my_leaves, my_total = leave_svc.list_my_leave_requests(self.mgr1)
        self.assertEqual(my_total, 1)
        self.assertEqual(my_leaves[0].id, mgr_leave.id)

        # Another Manager must NOT see mgr1's personal leave in team requests or review it
        mgr2_team, mgr2_total = leave_svc.list_team_leave_requests(self.mgr2)
        self.assertEqual(mgr2_total, 0)
        self.assertEqual(mgr2_team, [])
        with self.assertRaises(AuthorizationError):
            leave_svc.get_leave_request(self.mgr2, mgr_leave.id)
        with self.assertRaises(AuthorizationError):
            leave_svc.review_leave_request(
                self.mgr2,
                mgr_leave.id,
                decision=LeaveStatus.APPROVED,
            )

        # Manager cannot self-approve
        with self.assertRaises(AuthorizationError):
            leave_svc.review_leave_request(
                self.mgr1,
                mgr_leave.id,
                decision=LeaveStatus.APPROVED,
            )

        # Admin sees Manager personal leave and approves it
        all_leaves, all_total = leave_svc.list_all_leave_requests(self.admin)
        self.assertEqual(all_total, 1)
        self.assertEqual(all_leaves[0].id, mgr_leave.id)
        approved = leave_svc.review_leave_request(
            self.admin,
            mgr_leave.id,
            decision=LeaveStatus.APPROVED,
            review_comment="Approved by Admin",
        )
        self.assertEqual(approved.status, LeaveStatus.APPROVED)

        # Manager can cancel eligible personal leave
        cancelled = leave_svc.cancel_leave_request(self.mgr1, mgr_leave.id)
        self.assertEqual(cancelled.status, LeaveStatus.CANCELLED)


if __name__ == "__main__":
    unittest.main()
