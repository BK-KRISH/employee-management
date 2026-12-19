"""Append-only repository for ActivityLog data access operations."""

from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from app.models.activity_log import ActivityLog
from app.models.leave_request import LeaveRequest
from app.models.project import Project
from app.models.task import Task
from app.models.user import User


class ActivityLogRepository:
    """Encapsulates append-only SQLAlchemy 2.x queries for ActivityLog entities."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def create(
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
        """Append a new immutable audit log entry."""
        entry = ActivityLog(
            actor_id=actor_id,
            action=action,
            entity_type=entity_type,
            entity_id=entity_id,
            details=details,
            ip_address=ip_address,
        )
        self.db.add(entry)
        if commit:
            self.db.commit()
            self.db.refresh(entry)
        else:
            self.db.flush()
        return entry

    def get_all(
        self,
        *,
        actor_id: UUID | None = None,
        manager_scope_id: UUID | None = None,
        action: str | None = None,
        entity_type: str | None = None,
        start_date: datetime | None = None,
        end_date: datetime | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[ActivityLog], int]:
        """Return paginated activity logs matching optional filters."""
        filters: list[Any] = []
        if actor_id is not None:
            filters.append(ActivityLog.actor_id == actor_id)
        if manager_scope_id is not None:
            owned_project_ids = select(Project.id).where(
                or_(
                    Project.manager_id == manager_scope_id,
                    Project.backup_manager_id == manager_scope_id,
                )
            )
            owned_task_ids = (
                select(Task.id)
                .join(Project, Project.id == Task.project_id)
                .where(
                    or_(
                        Project.manager_id == manager_scope_id,
                        Project.backup_manager_id == manager_scope_id,
                    )
                )
            )
            reporting_leave_ids = (
                select(LeaveRequest.id)
                .join(User, User.id == LeaveRequest.employee_id)
                .where(User.reporting_manager_id == manager_scope_id)
            )
            filters.append(
                or_(
                    ActivityLog.actor_id == manager_scope_id,
                    and_(
                        ActivityLog.entity_type == "project",
                        ActivityLog.entity_id.in_(owned_project_ids),
                    ),
                    and_(
                        ActivityLog.entity_type == "task",
                        ActivityLog.entity_id.in_(owned_task_ids),
                    ),
                    and_(
                        ActivityLog.entity_type == "leave_request",
                        ActivityLog.entity_id.in_(reporting_leave_ids),
                    ),
                )
            )
        if action is not None:
            filters.append(ActivityLog.action == action)
        if entity_type is not None:
            filters.append(ActivityLog.entity_type == entity_type)
        if start_date is not None:
            filters.append(ActivityLog.created_at >= start_date)
        if end_date is not None:
            filters.append(ActivityLog.created_at <= end_date)

        count_stmt = select(func.count()).select_from(ActivityLog).where(*filters)
        total = self.db.scalar(count_stmt) or 0

        stmt = (
            select(ActivityLog)
            .where(*filters)
            .order_by(ActivityLog.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
        items = list(self.db.scalars(stmt).all())
        return items, total

    def get_by_entity(
        self,
        entity_type: str,
        entity_id: UUID,
        *,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[ActivityLog], int]:
        """Return paginated activity logs for a specific entity."""
        filters = [
            ActivityLog.entity_type == entity_type,
            ActivityLog.entity_id == entity_id,
        ]
        count_stmt = select(func.count()).select_from(ActivityLog).where(*filters)
        total = self.db.scalar(count_stmt) or 0

        stmt = (
            select(ActivityLog)
            .where(*filters)
            .order_by(ActivityLog.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
        items = list(self.db.scalars(stmt).all())
        return items, total
