"""Validation and ORM serialization tests for Pydantic v2 schemas."""

from datetime import date, datetime, timezone
import unittest
import uuid

from pydantic import ValidationError

from app.models.activity_log import ActivityLog
from app.models.project import Project, ProjectApprovalStatus, ProjectPriority, ProjectStatus
from app.models.task import Task, TaskPriority, TaskStatus
from app.models.user import User, UserRole
from app.schemas import (
    ActivityLogListResponse,
    ActivityLogResponse,
    CurrentUserResponse,
    LoginRequest,
    MessageResponse,
    PaginatedResponse,
    ProjectCreate,
    ProjectListResponse,
    ProjectMemberCreate,
    ProjectMemberResponse,
    ProjectResponse,
    ProjectUpdate,
    TaskCreate,
    TaskListResponse,
    TaskResponse,
    TaskStatusUpdate,
    TaskUpdate,
    TokenResponse,
    UserCreate,
    UserListResponse,
    UserPasswordUpdate,
    UserResponse,
    UserStatusUpdate,
    UserSummary,
    UserUpdate,
)


class TestSchemasValidation(unittest.TestCase):
    """Validate Pydantic v2 schemas, constraints, and ORM serialization."""

    def test_all_schemas_imported(self) -> None:
        self.assertIsNotNone(MessageResponse)
        self.assertIsNotNone(PaginatedResponse)
        self.assertIsNotNone(UserSummary)
        self.assertIsNotNone(UserListResponse)
        self.assertIsNotNone(UserUpdate)
        self.assertIsNotNone(UserStatusUpdate)
        self.assertIsNotNone(UserPasswordUpdate)
        self.assertIsNotNone(ProjectListResponse)
        self.assertIsNotNone(ProjectUpdate)
        self.assertIsNotNone(ProjectMemberCreate)
        self.assertIsNotNone(ProjectMemberResponse)
        self.assertIsNotNone(TaskListResponse)
        self.assertIsNotNone(TaskUpdate)
        self.assertIsNotNone(TaskStatusUpdate)
        self.assertIsNotNone(ActivityLogListResponse)

    def test_valid_user_create_accepted(self) -> None:
        payload = UserCreate(
            email="alice.smith@company.com",
            password="StrongPassword123!",
            full_name="Alice Smith",
            role=UserRole.MANAGER,
            department="Engineering",
        )
        self.assertEqual(payload.email, "alice.smith@company.com")
        self.assertEqual(payload.role, UserRole.MANAGER)

    def test_invalid_email_rejected(self) -> None:
        with self.assertRaises(ValidationError):
            UserCreate(
                email="not-an-email",
                password="StrongPassword123!",
                full_name="Alice Smith",
            )

    def test_user_response_does_not_expose_password_hash(self) -> None:
        now = datetime.now(timezone.utc)
        user_orm = User(
            id=uuid.uuid4(),
            email="bob@company.com",
            password_hash="$2b$12$fakehashedvalue",
            full_name="Bob Jones",
            role=UserRole.EMPLOYEE,
            is_active=True,
            created_at=now,
            updated_at=now,
        )
        response = UserResponse.model_validate(user_orm)
        dumped = response.model_dump()
        self.assertNotIn("password_hash", dumped)
        self.assertNotIn("password", dumped)
        self.assertNotIn("password_hash", UserResponse.model_fields)

    def test_valid_project_create_accepted(self) -> None:
        project = ProjectCreate(
            name="Cloud Migration",
            description="Migrate core services",
            status=ProjectStatus.ACTIVE,
            start_date=date(2026, 1, 1),
            end_date=date(2026, 6, 30),
        )
        self.assertEqual(project.name, "Cloud Migration")
        self.assertEqual(project.status, ProjectStatus.ACTIVE)

    def test_invalid_project_date_range_rejected(self) -> None:
        with self.assertRaises(ValidationError):
            ProjectCreate(
                name="Invalid Dates",
                start_date=date(2026, 6, 30),
                end_date=date(2026, 1, 1),
            )

        with self.assertRaises(ValidationError):
            ProjectUpdate(
                start_date=date(2026, 5, 10),
                end_date=date(2026, 5, 1),
            )

    def test_valid_task_create_accepted(self) -> None:
        assignee_id = uuid.uuid4()
        task = TaskCreate(
            title="Implement JWT middleware",
            priority=TaskPriority.HIGH,
            due_date=date(2026, 3, 15),
            assignee_id=assignee_id,
        )
        self.assertEqual(task.status, TaskStatus.TODO)
        self.assertEqual(task.priority, TaskPriority.HIGH)
        self.assertEqual(task.assignee_id, assignee_id)

    def test_invalid_task_status_rejected(self) -> None:
        with self.assertRaises(ValidationError):
            TaskCreate(title="Bad Status Task", status="invalid_status")

        with self.assertRaises(ValidationError):
            TaskStatusUpdate(status="blocked")

    def test_nullable_task_assignee_supported(self) -> None:
        task = TaskCreate(title="Unassigned Task", assignee_id=None)
        self.assertIsNone(task.assignee_id)

    def test_orm_serialization_representative_models(self) -> None:
        now = datetime.now(timezone.utc)
        user_id = uuid.uuid4()
        project_id = uuid.uuid4()
        task_id = uuid.uuid4()

        project_orm = Project(
            id=project_id,
            name="Portal V1",
            description="Internal portal",
            status=ProjectStatus.ACTIVE,
            priority=ProjectPriority.HIGH,
            approval_status=ProjectApprovalStatus.APPROVED,
            manager_id=user_id,
            created_by=user_id,
            is_deleted=False,
            created_at=now,
            updated_at=now,
        )
        project_resp = ProjectResponse.model_validate(project_orm)
        self.assertEqual(project_resp.id, project_id)
        self.assertEqual(project_resp.progress_percentage, 0.0)

        task_orm = Task(
            id=task_id,
            project_id=project_id,
            title="Setup Alembic",
            status=TaskStatus.DONE,
            priority=TaskPriority.MEDIUM,
            assignee_id=None,
            created_by=user_id,
            is_deleted=False,
            created_at=now,
            updated_at=now,
        )
        task_resp = TaskResponse.model_validate(task_orm)
        self.assertEqual(task_resp.id, task_id)
        self.assertIsNone(task_resp.assignee_id)

        log_orm = ActivityLog(
            id=uuid.uuid4(),
            actor_id=user_id,
            action="PROJECT_CREATED",
            entity_type="project",
            entity_id=project_id,
            details={"name": "Portal V1"},
            ip_address="127.0.0.1",
            created_at=now,
        )
        log_resp = ActivityLogResponse.model_validate(log_orm)
        self.assertEqual(log_resp.details, {"name": "Portal V1"})
        self.assertNotIn("ip_address", log_resp.model_dump())

    def test_auth_schemas_validate_expected_inputs(self) -> None:
        login = LoginRequest(email="admin@company.com", password="SecretPassword123")
        self.assertEqual(login.email, "admin@company.com")

        token_resp = TokenResponse(
            access_token="header.payload.sig",
            expires_in=900,
        )
        self.assertEqual(token_resp.token_type, "bearer")
        self.assertNotIn("refresh_token", token_resp.model_dump())

        now = datetime.now(timezone.utc)
        user_orm = User(
            id=uuid.uuid4(),
            email="admin@company.com",
            password_hash="$2b$12$hashed",
            full_name="System Admin",
            role=UserRole.ADMIN,
            is_active=True,
            created_at=now,
            updated_at=now,
        )
        current_user = CurrentUserResponse.model_validate(user_orm)
        self.assertEqual(current_user.role, UserRole.ADMIN)
        self.assertNotIn("password_hash", current_user.model_dump())


if __name__ == "__main__":
    unittest.main()
