"""Pydantic v2 schemas for read-only ActivityLog resources."""

from datetime import datetime
from typing import Any
from uuid import UUID

from app.schemas.common import ORMBaseSchema, PaginatedResponse
from app.schemas.user import UserSummary


class ActivityLogResponse(ORMBaseSchema):
    """Read-only representation of an audit trail event."""

    id: UUID
    actor_id: UUID | None = None
    actor: UserSummary | None = None
    action: str
    entity_type: str
    entity_id: UUID | None = None
    details: dict[str, Any] | None = None
    created_at: datetime


class ActivityLogListResponse(PaginatedResponse[ActivityLogResponse]):
    """Paginated list of activity log entries."""
