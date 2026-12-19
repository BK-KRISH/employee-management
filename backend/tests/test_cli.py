"""Unit tests for the initial Admin bootstrap CLI."""

import unittest
from unittest.mock import patch

from sqlalchemy import create_engine, event
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, sessionmaker

from app.cli import build_parser, seed_admin
from app.db.base import Base
import app.models  # noqa: F401
from app.models.user import UserRole
from app.repositories import ActivityLogRepository, UserRepository
from app.services.auth_service import hash_password, verify_password


class TestAdminBootstrapCLI(unittest.TestCase):
    """Test seed-admin CLI validation, security, and rollback behavior."""

    def setUp(self) -> None:
        self.engine = create_engine("sqlite:///:memory:")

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

    def tearDown(self) -> None:
        Base.metadata.drop_all(self.engine)
        self.engine.dispose()

    def test_cli_parser_supports_seed_admin(self) -> None:
        parser = build_parser()
        args = parser.parse_args(["seed-admin"])
        self.assertEqual(args.command, "seed-admin")

    def test_successful_admin_creation_hashing_and_activity_log(self) -> None:
        with (
            patch("builtins.input", side_effect=["admin@company.com", "Root Admin"]),
            patch("getpass.getpass", side_effect=["StrongPass123!", "StrongPass123!"]),
        ):
            exit_code = seed_admin(session_factory=self.SessionLocal)

        self.assertEqual(exit_code, 0)

        with self.SessionLocal() as db:
            user_repo = UserRepository(db)
            admin = user_repo.get_by_email("admin@company.com")
            self.assertIsNotNone(admin)
            self.assertEqual(admin.role, UserRole.ADMIN)
            self.assertTrue(admin.is_active)
            self.assertNotEqual(admin.password_hash, "StrongPass123!")
            self.assertTrue(verify_password("StrongPass123!", admin.password_hash))

            logs, total = ActivityLogRepository(db).get_all(action="ADMIN_BOOTSTRAPPED")
            self.assertEqual(total, 1)
            self.assertEqual(logs[0].entity_id, admin.id)
            self.assertEqual(
                logs[0].details,
                {"email": "admin@company.com", "role": "admin"},
            )

    def test_invalid_email_rejected(self) -> None:
        with patch("builtins.input", side_effect=["not-an-email"]):
            exit_code = seed_admin(session_factory=self.SessionLocal)
        self.assertEqual(exit_code, 1)

    def test_short_password_rejected(self) -> None:
        with (
            patch("builtins.input", side_effect=["admin@company.com", "Root Admin"]),
            patch("getpass.getpass", side_effect=["short", "short"]),
        ):
            exit_code = seed_admin(session_factory=self.SessionLocal)
        self.assertEqual(exit_code, 1)

    def test_password_mismatch_rejected(self) -> None:
        with (
            patch("builtins.input", side_effect=["admin@company.com", "Root Admin"]),
            patch("getpass.getpass", side_effect=["StrongPass123!", "DifferentPass123!"]),
        ):
            exit_code = seed_admin(session_factory=self.SessionLocal)
        self.assertEqual(exit_code, 1)

    def test_duplicate_admin_prevented(self) -> None:
        with self.SessionLocal() as db:
            UserRepository(db).create(
                email="existing.admin@company.com",
                password_hash=hash_password("StrongPass123!"),
                full_name="Existing Admin",
                role=UserRole.ADMIN,
            )

        exit_code = seed_admin(session_factory=self.SessionLocal)
        self.assertEqual(exit_code, 1)

    def test_existing_email_prevented(self) -> None:
        with self.SessionLocal() as db:
            UserRepository(db).create(
                email="taken@company.com",
                password_hash=hash_password("StrongPass123!"),
                full_name="Existing Employee",
                role=UserRole.EMPLOYEE,
            )

        with patch("builtins.input", side_effect=["taken@company.com"]):
            exit_code = seed_admin(session_factory=self.SessionLocal)
        self.assertEqual(exit_code, 1)

    def test_database_failure_triggers_rollback(self) -> None:
        session: Session = self.SessionLocal()
        with (
            patch("builtins.input", side_effect=["admin@company.com", "Root Admin"]),
            patch("getpass.getpass", side_effect=["StrongPass123!", "StrongPass123!"]),
            patch.object(UserRepository, "create", side_effect=SQLAlchemyError("db failure")),
            patch.object(session, "rollback", wraps=session.rollback) as mock_rollback,
            patch.object(session, "close", wraps=session.close) as mock_close,
        ):
            exit_code = seed_admin(session_factory=lambda: session)

        self.assertEqual(exit_code, 1)
        mock_rollback.assert_called_once()
        mock_close.assert_called_once()

    def test_activity_log_failure_rolls_back_admin_creation(self) -> None:
        session: Session = self.SessionLocal()
        with (
            patch("builtins.input", side_effect=["admin@company.com", "Root Admin"]),
            patch("getpass.getpass", side_effect=["StrongPass123!", "StrongPass123!"]),
            patch(
                "app.cli.ActivityLogService.log_event",
                side_effect=SQLAlchemyError("audit log write failed"),
            ),
            patch.object(session, "rollback", wraps=session.rollback) as mock_rollback,
            patch.object(session, "close", wraps=session.close) as mock_close,
        ):
            exit_code = seed_admin(session_factory=lambda: session)

        self.assertEqual(exit_code, 1)
        mock_rollback.assert_called_once()
        mock_close.assert_called_once()

        with self.SessionLocal() as verify_db:
            self.assertIsNone(UserRepository(verify_db).get_by_email("admin@company.com"))
            _, total_logs = ActivityLogRepository(verify_db).get_all()
            self.assertEqual(total_logs, 0)


if __name__ == "__main__":
    unittest.main()
