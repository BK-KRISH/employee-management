"""Repository for Task data access operations."""

from datetime import date
from typing import Any
from uuid import UUID

from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from app.models.task import Task, TaskPriority, TaskStatus

_ALLOWED_UPDATE_FIELDS = frozenset(
    {"title", "description", "status", "priority", "due_date", "assignee_id"}
)


class TaskRepository:
    """Encapsulates synchronous SQLAlchemy 2.x queries for Task entities."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def get_by_id(self, task_id: UUID, *, include_deleted: bool = False) -> Task | None:
        """Fetch a task by ID, excluding soft-deleted records by default."""
        stmt = select(Task).where(Task.id == task_id)
        if not include_deleted:
            stmt = stmt.where(Task.is_deleted.is_(False))
        return self.db.scalar(stmt)

    def _list_with_filters(
        self,
        filters: list[Any],
        *,
        limit: int,
        offset: int,
    ) -> tuple[list[Task], int]:
        """Execute paginated task query with shared count logic."""
        count_stmt = select(func.count()).select_from(Task).where(*filters)
        total = self.db.scalar(count_stmt) or 0

        stmt = (
            select(Task)
            .where(*filters)
            .order_by(Task.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
        items = list(self.db.scalars(stmt).all())
        return items, total

    def get_by_project(
        self,
        project_id: UUID,
        *,
        status: TaskStatus | None = None,
        priority: TaskPriority | None = None,
        assignee_id: UUID | None = None,
        include_deleted: bool = False,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[Task], int]:
        """Return paginated tasks within a project matching optional filters."""
        filters: list[Any] = [Task.project_id == project_id]
        if not include_deleted:
            filters.append(Task.is_deleted.is_(False))
        if status is not None:
            filters.append(Task.status == status)
        if priority is not None:
            filters.append(Task.priority == priority)
        if assignee_id is not None:
            filters.append(Task.assignee_id == assignee_id)

        return self._list_with_filters(filters, limit=limit, offset=offset)

    def get_task_counts_for_project(self, project_id: UUID) -> tuple[int, int]:
        """Return (completed_active_tasks, total_active_tasks) for a project."""
        total_stmt = (
            select(func.count())
            .select_from(Task)
            .where(Task.project_id == project_id, Task.is_deleted.is_(False))
        )
        completed_stmt = (
            select(func.count())
            .select_from(Task)
            .where(
                Task.project_id == project_id,
                Task.is_deleted.is_(False),
                Task.status == TaskStatus.DONE,
            )
        )
        total = self.db.scalar(total_stmt) or 0
        completed = self.db.scalar(completed_stmt) or 0
        return completed, total

    def count_tasks(
        self,
        *,
        project_ids: list[UUID] | None = None,
        assignee_id: UUID | None = None,
        status: TaskStatus | None = None,
        exclude_status: TaskStatus | None = None,
        overdue_before: date | None = None,
    ) -> int:
        """Count active (non-deleted) tasks matching optional filters."""
        filters: list[Any] = [Task.is_deleted.is_(False)]
        if project_ids is not None:
            if not project_ids:
                return 0
            filters.append(Task.project_id.in_(project_ids))
        if assignee_id is not None:
            filters.append(Task.assignee_id == assignee_id)
        if status is not None:
            filters.append(Task.status == status)
        if exclude_status is not None:
            filters.append(Task.status != exclude_status)
        if overdue_before is not None:
            filters.append(Task.due_date.is_not(None))
            filters.append(Task.due_date < overdue_before)
        stmt = select(func.count()).select_from(Task).where(*filters)
        return self.db.scalar(stmt) or 0

    def get_assigned_tasks(
        self,
        assignee_id: UUID,
        *,
        status: TaskStatus | None = None,
        priority: TaskPriority | None = None,
        include_deleted: bool = False,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[Task], int]:
        """Return paginated tasks assigned to a specific user."""
        filters: list[Any] = [Task.assignee_id == assignee_id]
        if not include_deleted:
            filters.append(Task.is_deleted.is_(False))
        if status is not None:
            filters.append(Task.status == status)
        if priority is not None:
            filters.append(Task.priority == priority)

        return self._list_with_filters(filters, limit=limit, offset=offset)

    def get_task_counts_for_project(self, project_id: UUID) -> tuple[int, int]:
        """Return (completed_active_tasks, total_active_tasks) for a project."""
        total_stmt = (
            select(func.count())
            .select_from(Task)
            .where(Task.project_id == project_id, Task.is_deleted.is_(False))
        )
        completed_stmt = (
            select(func.count())
            .select_from(Task)
            .where(
                Task.project_id == project_id,
                Task.is_deleted.is_(False),
                Task.status == TaskStatus.DONE,
            )
        )
        total = self.db.scalar(total_stmt) or 0
        completed = self.db.scalar(completed_stmt) or 0
        return completed, total

    def count_tasks(
        self,
        *,
        project_ids: list[UUID] | None = None,
        assignee_id: UUID | None = None,
        status: TaskStatus | None = None,
        exclude_status: TaskStatus | None = None,
        overdue_before: date | None = None,
    ) -> int:
        """Count active (non-deleted) tasks matching optional filters."""
        filters: list[Any] = [Task.is_deleted.is_(False)]
        if project_ids is not None:
            if not project_ids:
                return 0
            filters.append(Task.project_id.in_(project_ids))
        if assignee_id is not None:
            filters.append(Task.assignee_id == assignee_id)
        if status is not None:
            filters.append(Task.status == status)
        if exclude_status is not None:
            filters.append(Task.status != exclude_status)
        if overdue_before is not None:
            filters.append(Task.due_date.is_not(None))
            filters.append(Task.due_date < overdue_before)
        stmt = select(func.count()).select_from(Task).where(*filters)
        return self.db.scalar(stmt) or 0

    def create(
        self,
        *,
        project_id: UUID,
        title: str,
        created_by: UUID,
        description: str | None = None,
        status: TaskStatus = TaskStatus.TODO,
        priority: TaskPriority = TaskPriority.MEDIUM,
        due_date: date | None = None,
        assignee_id: UUID | None = None,
    ) -> Task:
        """Persist a new Task record."""
        task = Task(
            project_id=project_id,
            title=title,
            description=description,
            status=status,
            priority=priority,
            due_date=due_date,
            assignee_id=assignee_id,
            created_by=created_by,
        )
        self.db.add(task)
        self.db.commit()
        self.db.refresh(task)
        return task

    def update(self, task: Task, **fields: Any) -> Task:
        """Update permitted task fields; protects project_id and created_by."""
        for key, value in fields.items():
            if key in _ALLOWED_UPDATE_FIELDS:
                setattr(task, key, value)
        self.db.commit()
        self.db.refresh(task)
        return task

    def update_status(self, task: Task, status: TaskStatus) -> Task:
        """Transition a task's status."""
        task.status = status
        self.db.commit()
        self.db.refresh(task)
        return task

    def get_overlapping_tasks_for_employee(
        self,
        employee_id: UUID,
        start_date: date,
        end_date: date,
    ) -> list[Task]:
        """Return active non-done tasks assigned to employee_id overlapping [start_date, end_date]."""
        overlap_condition = or_(
            and_(
                Task.start_date.is_not(None),
                Task.due_date.is_not(None),
                Task.start_date <= end_date,
                Task.due_date >= start_date,
            ),
            and_(
                Task.start_date.is_(None),
                Task.due_date.is_not(None),
                Task.due_date >= start_date,
                Task.due_date <= end_date,
            ),
            and_(
                Task.start_date.is_not(None),
                Task.due_date.is_(None),
                Task.start_date <= end_date,
            ),
        )
        stmt = (
            select(Task)
            .where(
                Task.assignee_id == employee_id,
                Task.is_deleted.is_(False),
                Task.status != TaskStatus.DONE,
                overlap_condition,
            )
            .order_by(Task.due_date.asc().nulls_last(), Task.created_at.desc())
        )
        return list(self.db.scalars(stmt).all())

    def soft_delete(self, task: Task) -> Task:
        """Mark a Task as soft-deleted without removing the database row."""
        task.is_deleted = True
        self.db.commit()
        self.db.refresh(task)
        return task
