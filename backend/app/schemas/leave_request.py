"""Pydantic v2 schemas for LeaveRequest resources and task coverage."""

from datetime import date, datetime
from uuid import UUID

from pydantic import Field, model_validator

from app.models.leave_request import LeaveStatus
from app.models.task import TaskPriority, TaskStatus
from app.schemas.common import ORMBaseSchema, PaginatedResponse, StrictInputSchema
from app.schemas.user import UserSummary


class LeaveRequestCreate(StrictInputSchema):
    """Payload for submitting a new employee leave request."""

    start_date: date
    end_date: date
    reason: str = Field(..., min_length=1, max_length=2000)

    @model_validator(mode="after")
    def validate_date_range(self) -> "LeaveRequestCreate":
        """Ensure end_date is on or after start_date."""
        if self.end_date < self.start_date:
            raise ValueError("end_date cannot be earlier than start_date")
        return self


class LeaveReviewRequest(StrictInputSchema):
    """Payload for approving or rejecting a pending leave request."""

    review_comment: str | None = Field(default=None, max_length=2000)


class LeaveOverrideRequest(StrictInputSchema):
    """Payload for Admin override of an existing leave decision."""

    status: LeaveStatus
    review_comment: str = Field(..., min_length=3, max_length=2000)

    @model_validator(mode="after")
    def validate_override_status(self) -> "LeaveOverrideRequest":
        """Ensure Admin override targets a valid decision state."""
        if self.status not in {LeaveStatus.APPROVED, LeaveStatus.REJECTED}:
            raise ValueError("status must be 'approved' or 'rejected'")
        return self


class LeaveRequestResponse(ORMBaseSchema):
    """Public leave request representation with employee and reviewer summaries."""

    id: UUID
    employee_id: UUID
    employee: UserSummary | None = None
    reviewer_id: UUID | None = None
    reviewer: UserSummary | None = None
    start_date: date
    end_date: date
    reason: str
    status: LeaveStatus
    review_comment: str | None = None
    reviewed_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class LeaveRequestListResponse(PaginatedResponse[LeaveRequestResponse]):
    """Paginated list of leave requests."""


class LeaveCoverageTaskResponse(ORMBaseSchema):
    """Task summary for leave coverage review without mutating task state."""

    id: UUID
    project_id: UUID
    project_name: str | None = None
    title: str
    description: str | None = None
    status: TaskStatus
    priority: TaskPriority
    start_date: date | None = None
    due_date: date | None = None
    assignee_id: UUID | None = None
    created_at: datetime
    updated_at: datetime
