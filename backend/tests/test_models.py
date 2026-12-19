"""Metadata and structural validation tests for core SQLAlchemy models."""

import unittest

from sqlalchemy import UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB, UUID as PG_UUID

from app.db.base import Base
from app.main import app
from app.models import (
    ActivityLog,
    LeaveRequest,
    LeaveStatus,
    Project,
    ProjectApprovalStatus,
    ProjectMember,
    ProjectPriority,
    ProjectStatus,
    RefreshToken,
    Task,
    TaskPriority,
    TaskStatus,
    User,
    UserRole,
)


class TestModelsMetadata(unittest.TestCase):
    """Validate SQLAlchemy 2.0 model definitions without requiring a live database."""

    def test_all_seven_models_registered_in_metadata(self) -> None:
        expected_tables = {
            "users",
            "projects",
            "project_members",
            "tasks",
            "leave_requests",
            "activity_logs",
            "refresh_tokens",
        }
        self.assertEqual(set(Base.metadata.tables.keys()), expected_tables)

    def test_uuid_primary_keys(self) -> None:
        for model in (
            User,
            Project,
            ProjectMember,
            Task,
            LeaveRequest,
            ActivityLog,
            RefreshToken,
        ):
            table = model.__table__
            pk_cols = list(table.primary_key.columns)
            self.assertEqual(len(pk_cols), 1, f"{model.__name__} should have 1 PK column")
            self.assertEqual(pk_cols[0].name, "id")
            self.assertIsInstance(pk_cols[0].type, PG_UUID)
            self.assertTrue(pk_cols[0].type.as_uuid)

    def test_enum_values(self) -> None:
        self.assertEqual([e.value for e in UserRole], ["admin", "manager", "employee"])
        self.assertEqual(
            [e.value for e in ProjectStatus],
            ["planning", "active", "on_hold", "completed", "archived"],
        )
        self.assertEqual(
            [e.value for e in ProjectPriority],
            ["low", "medium", "high", "critical"],
        )
        self.assertEqual(
            [e.value for e in ProjectApprovalStatus],
            ["pending", "approved", "rejected"],
        )
        self.assertEqual(
            [e.value for e in TaskStatus],
            ["todo", "in_progress", "in_review", "done"],
        )
        self.assertEqual(
            [e.value for e in TaskPriority],
            ["low", "medium", "high", "critical"],
        )
        self.assertEqual(
            [e.value for e in LeaveStatus],
            ["pending", "approved", "rejected", "cancelled"],
        )

    def test_foreign_keys_resolve(self) -> None:
        def fk_targets(table_name: str) -> set[str]:
            table = Base.metadata.tables[table_name]
            return {fk.target_fullname for fk in table.foreign_keys}

        self.assertEqual(fk_targets("users"), {"users.id"})
        self.assertEqual(fk_targets("projects"), {"users.id"})
        self.assertEqual(fk_targets("project_members"), {"projects.id", "users.id"})
        self.assertEqual(fk_targets("tasks"), {"projects.id", "users.id"})
        self.assertEqual(fk_targets("leave_requests"), {"users.id"})
        self.assertEqual(fk_targets("activity_logs"), {"users.id"})
        self.assertEqual(fk_targets("refresh_tokens"), {"users.id"})

    def test_project_member_unique_constraint(self) -> None:
        constraints = [
            c
            for c in ProjectMember.__table__.constraints
            if isinstance(c, UniqueConstraint)
        ]
        col_sets = [tuple(col.name for col in c.columns) for c in constraints]
        self.assertIn(("project_id", "user_id"), col_sets)

    def test_task_composite_index(self) -> None:
        index_cols = [
            tuple(col.name for col in idx.columns)
            for idx in Task.__table__.indexes
        ]
        self.assertIn(("project_id", "status", "is_deleted"), index_cols)

    def test_activity_log_jsonb_and_created_at_index(self) -> None:
        details_col = ActivityLog.__table__.c.details
        self.assertIsInstance(details_col.type, JSONB)
        self.assertTrue(ActivityLog.__table__.c.created_at.index)

    def test_refresh_token_unique_indexed_hash(self) -> None:
        token_hash_col = RefreshToken.__table__.c.token_hash
        self.assertTrue(token_hash_col.unique)
        self.assertTrue(token_hash_col.index)

    def test_health_routes_registered(self) -> None:
        paths = set(app.openapi()["paths"].keys())
        self.assertIn("/", paths)
        self.assertIn("/health", paths)
        self.assertIn("/api/v1/health", paths)
        self.assertIn("/api/v1/health/database", paths)


if __name__ == "__main__":
    unittest.main()
