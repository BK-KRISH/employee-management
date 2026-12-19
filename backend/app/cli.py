"""Secure CLI entrypoint for administrative bootstrap operations."""

import argparse
from collections.abc import Callable
import getpass
import os
import sys

from pydantic import EmailStr, TypeAdapter, ValidationError
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.db.session import SessionLocal, engine
from app.models.user import UserRole
from app.repositories.user_repository import UserRepository
from app.services.activity_log_service import ActivityLogService
from app.services.auth_service import hash_password

_email_adapter = TypeAdapter(EmailStr)


def seed_admin(
    *,
    session_factory: Callable[[], Session] | None = None,
) -> int:
    """Interactively (or via env vars) create the initial Admin user."""
    if session_factory is None:
        if engine is None:
            print(
                "Error: DATABASE_URL is not configured. Check backend/.env.",
                file=sys.stderr,
            )
            return 1
        session_factory = SessionLocal

    db = session_factory()
    try:
        user_repo = UserRepository(db)
        _, existing_admins = user_repo.get_all(role=UserRole.ADMIN, limit=1)
        if existing_admins > 0:
            print(
                "Bootstrap aborted: an Admin account already exists.",
                file=sys.stderr,
            )
            return 1

        raw_email = os.getenv("ADMIN_EMAIL") or input("Admin email: ")
        email_input = raw_email.strip()
        try:
            email = str(_email_adapter.validate_python(email_input))
        except ValidationError:
            print("Error: Invalid email address.", file=sys.stderr)
            return 1

        if user_repo.get_by_email(email) is not None:
            print(
                "Error: An account with that email already exists.",
                file=sys.stderr,
            )
            return 1

        raw_full_name = os.getenv("ADMIN_FULL_NAME") or input("Admin full name: ")
        full_name = raw_full_name.strip()
        if len(full_name) < 2:
            print(
                "Error: Full name must be at least 2 characters.",
                file=sys.stderr,
            )
            return 1

        password = os.getenv("ADMIN_PASSWORD")
        if not password:
            password = getpass.getpass("Admin password (min 8 chars): ")
            confirm = getpass.getpass("Confirm password: ")
            if password != confirm:
                print("Error: Passwords do not match.", file=sys.stderr)
                return 1

        if len(password) < 8:
            print(
                "Error: Password must be at least 8 characters.",
                file=sys.stderr,
            )
            return 1

        admin = user_repo.create(
            email=email,
            password_hash=hash_password(password),
            full_name=full_name,
            role=UserRole.ADMIN,
            is_active=True,
            commit=False,
        )
        ActivityLogService(db).log_event(
            actor_id=admin.id,
            action="ADMIN_BOOTSTRAPPED",
            entity_type="user",
            entity_id=admin.id,
            details={"email": admin.email, "role": admin.role.value},
            commit=False,
        )
        db.commit()
        db.refresh(admin)
        print(f"Initial Admin created successfully: {admin.email} ({admin.id})")
        return 0
    except SQLAlchemyError:
        db.rollback()
        print(
            "Error: Database operation failed while creating Admin account.",
            file=sys.stderr,
        )
        return 1
    except Exception:
        db.rollback()
        print(
            "Error: Unexpected failure while creating Admin account.",
            file=sys.stderr,
        )
        return 1
    finally:
        db.close()


def build_parser() -> argparse.ArgumentParser:
    """Build the CLI argument parser."""
    parser = argparse.ArgumentParser(
        prog="python -m app.cli",
        description="Administrative CLI for the ATS Employee & Project Management Portal.",
    )
    subparsers = parser.add_subparsers(dest="command", required=True)
    subparsers.add_parser(
        "seed-admin",
        help="Create the initial Admin account (fails if an Admin already exists).",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    """CLI entrypoint."""
    parser = build_parser()
    args = parser.parse_args(argv)
    if args.command == "seed-admin":
        return seed_admin()
    parser.print_help()
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
