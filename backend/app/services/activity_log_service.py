"""Append-only service for recording and querying audit activity logs."""

from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy.orm import Session

from app.models.activity_log import ActivityLog
from app.models.user import User, UserRole
from app.repositories.activity_log_repository import ActivityLogRepository

_SENSITIVE_KEYS = frozenset(
    {
        "password",
        "password_hash",
        "current_password",
        "new_password",
        "token",
        "access_token",
        "refresh_token",
        "token_hash",
        "secret",
        "jwt_secret_key",
    }
)


def _sanitize_details(details: dict[str, Any] | None) -> dict[str, Any] | None:
    """Strip sensitive keys recursively before persisting audit metadata."""
    if details is None:
        return None
    sanitized: dict[str, Any] = {}
    for key, value in details.items():
        if key.lower() in _SENSITIVE_KEYS:
            continue
        if isinstance(value, dict):
            sanitized[key] = _sanitize_details(value)
        else:
            sanitized[key] = value
    return sanitized


class ActivityLogService:
    """Provides append-only audit logging and role-scoped log queries."""

    def __init__(self, db: Session) -> None:
        self.db = db
        self.log_repo = ActivityLogRepository(db)

    def log_event(
        self,
        *,
        action: str,
        entity_type: str,
        actor_id: UUID | None = None,
        entity_id: UUID | None = None,
        details: dict[str, Any] | None = None,
        ip_address: str | None = None,
        commit: bool = True,
    ) -> ActivityLog:
        """Record an immutable audit event without sensitive credentials."""
        clean_details = _sanitize_details(details)
        return self.log_repo.create(
            actor_id=actor_id,
            action=action,
            entity_type=entity_type,
            entity_id=entity_id,
            details=clean_details,
            ip_address=ip_address,
            commit=commit,
        )

    def list_logs(
        self,
        actor: User,
        *,
        actor_id: UUID | None = None,
        action: str | None = None,
        entity_type: str | None = None,
        start_date: datetime | None = None,
        end_date: datetime | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[ActivityLog], int]:
        """List activity logs scoped by the requesting user's role."""
        effective_actor_id = actor_id
        manager_scope_id: UUID | None = None

        if actor.role == UserRole.EMPLOYEE:
            effective_actor_id = actor.id
        elif actor.role == UserRole.MANAGER:
            manager_scope_id = actor.id

        return self.log_repo.get_all(
            actor_id=effective_actor_id,
            manager_scope_id=manager_scope_id,
            action=action,
            entity_type=entity_type,
            start_date=start_date,
            end_date=end_date,
            limit=limit,
            offset=offset,
        )
