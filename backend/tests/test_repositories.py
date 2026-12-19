"""Unit tests for the SQLAlchemy 2.x repository layer using SQLite in-memory."""

from datetime import date, datetime, timedelta, timezone
import unittest
import uuid

from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker

from app.db.base import Base
import app.models  # noqa: F401
from app.models.project import ProjectStatus
from app.models.task import TaskPriority, TaskStatus
from app.models.user import UserRole
from app.repositories import (
    ActivityLogRepository,
    ProjectMemberRepository,
    ProjectRepository,
    RefreshTokenRepository,
    TaskRepository,
    UserRepository,
)


class TestRepositories(unittest.TestCase):
    """Test repository queries, filtering, pagination, and transactions."""

    def setUp(self) -> None:
        self.engine = create_engine("sqlite:///:memory:")

        @event.listens_for(self.engine, "connect")
        def _enable_sqlite_fks(dbapi_conn, _conn_record) -> None:
            cursor = dbapi_conn.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

        Base.metadata.create_all(self.engine)
        self.SessionLocal = sessionmaker(bind=self.engine, autocommit=False, autoflush=False)
        self.db: Session = self.SessionLocal()

    def tearDown(self) -> None:
        self.db.close()
        Base.metadata.drop_all(self.engine)
        self.engine.dispose()

    def test_repository_imports(self) -> None:
        self.assertIsNotNone(UserRepository)
        self.assertIsNotNone(ProjectRepository)
        self.assertIsNotNone(ProjectMemberRepository)
        self.assertIsNotNone(TaskRepository)
        self.assertIsNotNone(ActivityLogRepository)
        self.assertIsNotNone(RefreshTokenRepository)

    def test_user_lookup_filtering_and_pagination(self) -> None:
        repo = UserRepository(self.db)
        u1 = repo.create(
            email="admin@example.com",
            password_hash="hash1",
            full_name="Admin User",
            role=UserRole.ADMIN,
            department="IT",
        )
        u2 = repo.create(
            email="mgr@example.com",
            password_hash="hash2",
            full_name="Manager User",
            role=UserRole.MANAGER,
            department="Engineering",
        )
        u3 = repo.create(
            email="emp@example.com",
            password_hash="hash3",
            full_name="Employee User",
            role=UserRole.EMPLOYEE,
            department="Engineering",
            is_active=False,
        )

        self.assertEqual(repo.get_by_id(u1.id).email, "admin@example.com")
        self.assertEqual(repo.get_by_email("mgr@example.com").id, u2.id)

        eng_users, eng_total = repo.get_all(department="Engineering")
        self.assertEqual(eng_total, 2)
        self.assertEqual(len(eng_users), 2)

        active_eng, active_total = repo.get_all(department="Engineering", is_active=True)
        self.assertEqual(active_total, 1)
        self.assertEqual(active_eng[0].id, u2.id)

        page_items, all_total = repo.get_all(limit=2, offset=1)
        self.assertEqual(all_total, 3)
        self.assertEqual(len(page_items), 2)

        repo.update(u3, job_title="Backend Engineer")
        self.assertEqual(u3.job_title, "Backend Engineer")

        repo.update_status(u3, True)
        self.assertTrue(u3.is_active)

    def test_project_soft_delete_and_filtering(self) -> None:
        user_repo = UserRepository(self.db)
        proj_repo = ProjectRepository(self.db)

        mgr = user_repo.create(
            email="pm@example.com",
            password_hash="hash",
            full_name="PM",
            role=UserRole.MANAGER,
        )
        p1 = proj_repo.create(
            name="Alpha",
            manager_id=mgr.id,
            created_by=mgr.id,
            status=ProjectStatus.ACTIVE,
        )
        p2 = proj_repo.create(
            name="Beta",
            manager_id=mgr.id,
            created_by=mgr.id,
            status=ProjectStatus.PLANNING,
        )

        proj_repo.soft_delete(p2)
        self.assertIsNone(proj_repo.get_by_id(p2.id))
        self.assertIsNotNone(proj_repo.get_by_id(p2.id, include_deleted=True))

        items, total = proj_repo.get_all(manager_id=mgr.id)
        self.assertEqual(total, 1)
        self.assertEqual(items[0].id, p1.id)

        proj_repo.update(p1, status=ProjectStatus.COMPLETED, end_date=date(2026, 12, 31))
        self.assertEqual(p1.status, ProjectStatus.COMPLETED)

    def test_project_member_duplicate_detection_and_removal(self) -> None:
        user_repo = UserRepository(self.db)
        proj_repo = ProjectRepository(self.db)
        member_repo = ProjectMemberRepository(self.db)

        mgr = user_repo.create(email="m@example.com", password_hash="h", full_name="M", role=UserRole.MANAGER)
        emp = user_repo.create(email="e@example.com", password_hash="h", full_name="E")
        proj = proj_repo.create(name="Portal", manager_id=mgr.id, created_by=mgr.id)

        member = member_repo.add_member(proj.id, emp.id)
        self.assertIsNotNone(member_repo.get_by_id(member.id))

        with self.assertRaises(ValueError):
            member_repo.add_member(proj.id, emp.id)

        members, total = member_repo.get_project_members(proj.id)
        self.assertEqual(total, 1)
        self.assertEqual(members[0].user_id, emp.id)

        member_repo.remove_member(member)
        _, total_after = member_repo.get_project_members(proj.id)
        self.assertEqual(total_after, 0)

    def test_task_soft_delete_filtering_and_protected_fields(self) -> None:
        user_repo = UserRepository(self.db)
        proj_repo = ProjectRepository(self.db)
        task_repo = TaskRepository(self.db)

        mgr = user_repo.create(email="m2@example.com", password_hash="h", full_name="M2", role=UserRole.MANAGER)
        emp = user_repo.create(email="e2@example.com", password_hash="h", full_name="E2")
        proj = proj_repo.create(name="Core", manager_id=mgr.id, created_by=mgr.id)

        t1 = task_repo.create(
            project_id=proj.id,
            title="Build API",
            created_by=mgr.id,
            assignee_id=emp.id,
            priority=TaskPriority.HIGH,
            status=TaskStatus.IN_PROGRESS,
        )
        t2 = task_repo.create(
            project_id=proj.id,
            title="Write Docs",
            created_by=mgr.id,
            priority=TaskPriority.LOW,
        )

        task_repo.soft_delete(t2)
        self.assertIsNone(task_repo.get_by_id(t2.id))

        proj_tasks, proj_total = task_repo.get_by_project(
            proj.id,
            status=TaskStatus.IN_PROGRESS,
            priority=TaskPriority.HIGH,
            assignee_id=emp.id,
        )
        self.assertEqual(proj_total, 1)
        self.assertEqual(proj_tasks[0].id, t1.id)

        assigned, assigned_total = task_repo.get_assigned_tasks(emp.id)
        self.assertEqual(assigned_total, 1)
        self.assertEqual(assigned[0].id, t1.id)

        # Ensure project_id and created_by remain protected from general update
        fake_uuid = uuid.uuid4()
        task_repo.update(t1, title="Build REST API", project_id=fake_uuid, created_by=fake_uuid)
        self.assertEqual(t1.title, "Build REST API")
        self.assertEqual(t1.project_id, proj.id)
        self.assertEqual(t1.created_by, mgr.id)

        task_repo.update_status(t1, TaskStatus.DONE)
        self.assertEqual(t1.status, TaskStatus.DONE)

    def test_activity_log_append_only_create_and_read(self) -> None:
        user_repo = UserRepository(self.db)
        log_repo = ActivityLogRepository(self.db)

        user = user_repo.create(email="actor@example.com", password_hash="h", full_name="Actor")
        entity_id = uuid.uuid4()

        log_repo.create(
            actor_id=user.id,
            action="PROJECT_CREATED",
            entity_type="project",
            entity_id=entity_id,
            details={"name": "Portal"},
            ip_address="127.0.0.1",
        )
        log_repo.create(
            actor_id=user.id,
            action="LOGIN_SUCCESS",
            entity_type="auth",
        )

        all_logs, total = log_repo.get_all(actor_id=user.id, action="PROJECT_CREATED")
        self.assertEqual(total, 1)
        self.assertEqual(all_logs[0].details, {"name": "Portal"})

        entity_logs, entity_total = log_repo.get_by_entity("project", entity_id)
        self.assertEqual(entity_total, 1)

        self.assertFalse(hasattr(log_repo, "update"))
        self.assertFalse(hasattr(log_repo, "delete"))

    def test_refresh_token_lookup_revocation_and_cleanup(self) -> None:
        user_repo = UserRepository(self.db)
        token_repo = RefreshTokenRepository(self.db)

        user = user_repo.create(email="tok@example.com", password_hash="h", full_name="Tok")
        now = datetime.now(timezone.utc)

        t_active = token_repo.create(
            user_id=user.id,
            token_hash="sha256_hash_active",
            expires_at=now + timedelta(days=7),
        )
        t_expired = token_repo.create(
            user_id=user.id,
            token_hash="sha256_hash_expired",
            expires_at=now - timedelta(days=1),
        )

        fetched = token_repo.get_by_token_hash("sha256_hash_active")
        self.assertIsNotNone(fetched)
        self.assertEqual(fetched.id, t_active.id)
        expired_id = t_expired.id
        self.assertIsNotNone(token_repo.get_by_id(expired_id))

        token_repo.revoke(t_active)
        self.assertIsNotNone(t_active.revoked_at)

        t_second = token_repo.create(
            user_id=user.id,
            token_hash="sha256_hash_second",
            expires_at=now + timedelta(days=7),
        )
        revoked_count = token_repo.revoke_all_for_user(user.id)
        self.assertEqual(revoked_count, 2)  # t_expired + t_second
        self.db.refresh(t_second)
        self.assertIsNotNone(t_second.revoked_at)

        deleted_count = token_repo.delete_expired(now=now)
        self.assertEqual(deleted_count, 1)
        self.assertIsNone(token_repo.get_by_id(expired_id))


if __name__ == "__main__":
    unittest.main()
