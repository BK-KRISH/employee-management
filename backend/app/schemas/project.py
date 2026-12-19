"""Pydantic v2 schemas for Project resources and governance workflow."""

from datetime import date, datetime
from uuid import UUID

from pydantic import Field, model_validator

from app.models.project import ProjectApprovalStatus, ProjectPriority, ProjectStatus
from app.schemas.common import ORMBaseSchema, PaginatedResponse, StrictInputSchema
from app.schemas.user import UserSummary


def _validate_date_range(start_date: date | None, end_date: date | None) -> None:
    """Validate that end_date is not earlier than start_date when both are set."""
    if start_date is not None and end_date is not None and end_date < start_date:
        raise ValueError("end_date cannot be earlier than start_date")


class ProjectCreate(StrictInputSchema):
    """Payload for creating a new project or proposal."""

    name: str = Field(..., min_length=2, max_length=255)
    description: str | None = Field(default=None, max_length=5000)
    status: ProjectStatus = Field(default=ProjectStatus.PLANNING)
    priority: ProjectPriority = Field(default=ProjectPriority.MEDIUM)
    start_date: date | None = None
    end_date: date | None = None
    manager_id: UUID | None = None
    backup_manager_id: UUID | None = None

    @model_validator(mode="after")
    def check_dates(self) -> "ProjectCreate":
        """Ensure logical project start and end dates."""
        _validate_date_range(self.start_date, self.end_date)
        return self


class ProjectUpdate(StrictInputSchema):
    """Payload for updating project metadata; governance/ownership enforced in service."""

    name: str | None = Field(default=None, min_length=2, max_length=255)
    description: str | None = Field(default=None, max_length=5000)
    status: ProjectStatus | None = None
    priority: ProjectPriority | None = None
    start_date: date | None = None
    end_date: date | None = None
    manager_id: UUID | None = None
    backup_manager_id: UUID | None = None

    @model_validator(mode="after")
    def check_dates(self) -> "ProjectUpdate":
        """Ensure logical project start and end dates when both are provided."""
        _validate_date_range(self.start_date, self.end_date)
        return self


class ProjectRejectRequest(StrictInputSchema):
    """Payload for Admin rejection of a pending project proposal."""

    rejection_reason: str = Field(..., min_length=3, max_length=2000)


class ProjectResponse(ORMBaseSchema):
    """Public project representation with ownership, approval, and progress."""

    id: UUID
    name: str
    description: str | None = None
    status: ProjectStatus
    priority: ProjectPriority
    start_date: date | None = None
    end_date: date | None = None
    manager_id: UUID
    manager: UserSummary | None = None
    backup_manager_id: UUID | None = None
    backup_manager: UserSummary | None = None
    approval_status: ProjectApprovalStatus
    approved_by: UUID | None = None
    approver: UserSummary | None = None
    approved_at: datetime | None = None
    rejection_reason: str | None = None
    progress_percentage: float = Field(default=0.0, ge=0.0, le=100.0)
    created_at: datetime
    updated_at: datetime


class ProjectListResponse(PaginatedResponse[ProjectResponse]):
    """Paginated list of projects."""
