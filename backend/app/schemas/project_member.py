"""Pydantic v2 schemas for ProjectMember resources."""

from datetime import datetime
from uuid import UUID

from app.schemas.common import ORMBaseSchema, StrictInputSchema
from app.schemas.user import UserSummary


class ProjectMemberCreate(StrictInputSchema):
    """Payload for assigning an active employee to a project."""

    user_id: UUID


class ProjectMemberResponse(ORMBaseSchema):
    """Project membership representation with employee summary."""

    id: UUID
    project_id: UUID
    user_id: UUID
    joined_at: datetime
    user: UserSummary | None = None
