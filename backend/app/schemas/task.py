"""Pydantic v2 schemas for Task resources."""

from datetime import date, datetime
from uuid import UUID

from pydantic import Field

from app.models.task import TaskPriority, TaskStatus
from app.schemas.common import ORMBaseSchema, PaginatedResponse, StrictInputSchema
from app.schemas.user import UserSummary


class TaskCreate(StrictInputSchema):
    """Payload for creating a task inside a project."""

    title: str = Field(..., min_length=2, max_length=255)
    description: str | None = Field(default=None, max_length=5000)
    status: TaskStatus = Field(default=TaskStatus.TODO)
    priority: TaskPriority = Field(default=TaskPriority.MEDIUM)
    due_date: date | None = None
    assignee_id: UUID | None = None


class TaskUpdate(StrictInputSchema):
    """Payload for updating task fields; excludes project_id and created_by."""

    title: str | None = Field(default=None, min_length=2, max_length=255)
    description: str | None = Field(default=None, max_length=5000)
    status: TaskStatus | None = None
    priority: TaskPriority | None = None
    due_date: date | None = None
    assignee_id: UUID | None = None


class TaskStatusUpdate(StrictInputSchema):
    """Payload for transitioning a task's workflow status."""

    status: TaskStatus


class TaskReassignRequest(StrictInputSchema):
    """Payload for reassigning a task to a new eligible project employee."""

    assignee_id: UUID
    reason: str | None = Field(default=None, max_length=1000)


class TaskResponse(ORMBaseSchema):
    """Public task representation with optional primary assignee summary."""

    id: UUID
    project_id: UUID
    title: str
    description: str | None = None
    status: TaskStatus
    priority: TaskPriority
    due_date: date | None = None
    assignee_id: UUID | None = None
    assignee: UserSummary | None = None
    created_by: UUID
    created_at: datetime
    updated_at: datetime


class TaskListResponse(PaginatedResponse[TaskResponse]):
    """Paginated list of tasks."""
