"""Repository for ProjectMember data access operations."""

from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.project_member import ProjectMember


class ProjectMemberRepository:
    """Encapsulates synchronous SQLAlchemy 2.x queries for ProjectMember entities."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def get_by_id(self, member_id: UUID) -> ProjectMember | None:
        """Fetch a project membership record by primary key."""
        stmt = select(ProjectMember).where(ProjectMember.id == member_id)
        return self.db.scalar(stmt)

    def get_by_project_and_user(
        self,
        project_id: UUID,
        user_id: UUID,
    ) -> ProjectMember | None:
        """Fetch a membership record for a specific project and user pair."""
        stmt = select(ProjectMember).where(
            ProjectMember.project_id == project_id,
            ProjectMember.user_id == user_id,
        )
        return self.db.scalar(stmt)

    def get_project_members(
        self,
        project_id: UUID,
        *,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[ProjectMember], int]:
        """Return paginated members for a project and total member count."""
        count_stmt = (
            select(func.count())
            .select_from(ProjectMember)
            .where(ProjectMember.project_id == project_id)
        )
        total = self.db.scalar(count_stmt) or 0

        stmt = (
            select(ProjectMember)
            .where(ProjectMember.project_id == project_id)
            .order_by(ProjectMember.joined_at.asc())
            .limit(limit)
            .offset(offset)
        )
        items = list(self.db.scalars(stmt).all())
        return items, total

    def add_member(self, project_id: UUID, user_id: UUID) -> ProjectMember:
        """Add a user to a project, preventing duplicate memberships."""
        existing = self.get_by_project_and_user(project_id, user_id)
        if existing is not None:
            raise ValueError("User is already a member of this project.")

        member = ProjectMember(project_id=project_id, user_id=user_id)
        self.db.add(member)
        try:
            self.db.commit()
        except IntegrityError as exc:
            self.db.rollback()
            raise ValueError("User is already a member of this project.") from exc
        self.db.refresh(member)
        return member

    def remove_member(self, member: ProjectMember) -> None:
        """Remove a user's membership from a project."""
        self.db.delete(member)
        self.db.commit()
