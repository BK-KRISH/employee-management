"""Repository for Project data access operations."""

from datetime import date, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.models.project import (
    Project,
    ProjectApprovalStatus,
    ProjectPriority,
    ProjectStatus,
)
from app.models.project_member import ProjectMember

_ALLOWED_UPDATE_FIELDS = frozenset(
    {
        "name",
        "description",
        "status",
        "priority",
        "start_date",
        "end_date",
        "manager_id",
        "backup_manager_id",
    }
)


class ProjectRepository:
    """Encapsulates synchronous SQLAlchemy 2.x queries for Project entities."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def get_by_id(self, project_id: UUID, *, include_deleted: bool = False) -> Project | None:
        """Fetch a project by ID, excluding soft-deleted records by default."""
        stmt = select(Project).where(Project.id == project_id)
        if not include_deleted:
            stmt = stmt.where(Project.is_deleted.is_(False))
        return self.db.scalar(stmt)

    def get_all(
        self,
        *,
        status: ProjectStatus | None = None,
        approval_status: ProjectApprovalStatus | None = None,
        manager_id: UUID | None = None,
        include_deleted: bool = False,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[Project], int]:
        """Return paginated projects and total count matching optional filters."""
        filters = []
        if not include_deleted:
            filters.append(Project.is_deleted.is_(False))
        if status is not None:
            filters.append(Project.status == status)
        if approval_status is not None:
            filters.append(Project.approval_status == approval_status)
        if manager_id is not None:
            filters.append(
                or_(
                    Project.manager_id == manager_id,
                    Project.backup_manager_id == manager_id,
                )
            )

        count_stmt = select(func.count()).select_from(Project).where(*filters)
        total = self.db.scalar(count_stmt) or 0

        stmt = (
            select(Project)
            .where(*filters)
            .order_by(Project.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
        items = list(self.db.scalars(stmt).all())
        return items, total

    def get_projects_for_member(
        self,
        user_id: UUID,
        *,
        status: ProjectStatus | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[Project], int]:
        """Return paginated active projects where the user is a member."""
        filters = [
            ProjectMember.user_id == user_id,
            Project.is_deleted.is_(False),
        ]
        if status is not None:
            filters.append(Project.status == status)

        count_stmt = (
            select(func.count())
            .select_from(Project)
            .join(ProjectMember, ProjectMember.project_id == Project.id)
            .where(*filters)
        )
        total = self.db.scalar(count_stmt) or 0

        stmt = (
            select(Project)
            .join(ProjectMember, ProjectMember.project_id == Project.id)
            .where(*filters)
            .order_by(Project.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
        items = list(self.db.scalars(stmt).all())
        return items, total

    def count_projects(
        self,
        *,
        status: ProjectStatus | None = None,
        approval_status: ProjectApprovalStatus | None = None,
        manager_id: UUID | None = None,
    ) -> int:
        """Count non-deleted projects matching optional status and manager filters."""
        filters = [Project.is_deleted.is_(False)]
        if status is not None:
            filters.append(Project.status == status)
        if approval_status is not None:
            filters.append(Project.approval_status == approval_status)
        if manager_id is not None:
            filters.append(
                or_(
                    Project.manager_id == manager_id,
                    Project.backup_manager_id == manager_id,
                )
            )
        stmt = select(func.count()).select_from(Project).where(*filters)
        return self.db.scalar(stmt) or 0

    def create(
        self,
        *,
        name: str,
        manager_id: UUID,
        created_by: UUID,
        description: str | None = None,
        status: ProjectStatus = ProjectStatus.PLANNING,
        priority: ProjectPriority = ProjectPriority.MEDIUM,
        start_date: date | None = None,
        end_date: date | None = None,
        backup_manager_id: UUID | None = None,
        approval_status: ProjectApprovalStatus = ProjectApprovalStatus.PENDING,
        approved_by: UUID | None = None,
        approved_at: datetime | None = None,
    ) -> Project:
        """Persist a new Project record."""
        project = Project(
            name=name,
            description=description,
            status=status,
            priority=priority,
            start_date=start_date,
            end_date=end_date,
            manager_id=manager_id,
            backup_manager_id=backup_manager_id,
            approval_status=approval_status,
            approved_by=approved_by,
            approved_at=approved_at,
            created_by=created_by,
        )
        self.db.add(project)
        self.db.commit()
        self.db.refresh(project)
        return project

    def set_approval_status(
        self,
        project: Project,
        *,
        approval_status: ProjectApprovalStatus,
        approved_by: UUID,
        approved_at: datetime,
        rejection_reason: str | None = None,
    ) -> Project:
        """Update project approval governance fields."""
        project.approval_status = approval_status
        project.approved_by = approved_by
        project.approved_at = approved_at
        project.rejection_reason = rejection_reason
        self.db.commit()
        self.db.refresh(project)
        return project

    def update(self, project: Project, **fields: Any) -> Project:
        """Update permitted metadata fields on an existing Project."""
        for key, value in fields.items():
            if key in _ALLOWED_UPDATE_FIELDS:
                setattr(project, key, value)
        self.db.commit()
        self.db.refresh(project)
        return project

    def soft_delete(self, project: Project) -> Project:
        """Mark a Project as soft-deleted without removing the database row."""
        project.is_deleted = True
        self.db.commit()
        self.db.refresh(project)
        return project
