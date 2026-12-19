"""Repository for User data access operations."""

from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.user import User, UserRole

_ALLOWED_UPDATE_FIELDS = frozenset({"full_name", "role", "department", "job_title", "phone"})


class UserRepository:
    """Encapsulates synchronous SQLAlchemy 2.x queries for User entities."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def get_by_id(self, user_id: UUID) -> User | None:
        """Fetch a single user by primary key."""
        stmt = select(User).where(User.id == user_id)
        return self.db.scalar(stmt)

    def get_by_email(self, email: str) -> User | None:
        """Fetch a single user by unique email address."""
        stmt = select(User).where(User.email == email)
        return self.db.scalar(stmt)

    def get_all(
        self,
        *,
        role: UserRole | None = None,
        is_active: bool | None = None,
        department: str | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[User], int]:
        """Return paginated users and total count matching optional filters."""
        filters = []
        if role is not None:
            filters.append(User.role == role)
        if is_active is not None:
            filters.append(User.is_active == is_active)
        if department is not None:
            filters.append(User.department == department)

        count_stmt = select(func.count()).select_from(User).where(*filters)
        total = self.db.scalar(count_stmt) or 0

        stmt = (
            select(User)
            .where(*filters)
            .order_by(User.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
        items = list(self.db.scalars(stmt).all())
        return items, total

    def create(
        self,
        *,
        email: str,
        password_hash: str,
        full_name: str,
        role: UserRole = UserRole.EMPLOYEE,
        department: str | None = None,
        job_title: str | None = None,
        phone: str | None = None,
        is_active: bool = True,
        commit: bool = True,
    ) -> User:
        """Persist a new User record with an already-hashed password."""
        user = User(
            email=email,
            password_hash=password_hash,
            full_name=full_name,
            role=role,
            department=department,
            job_title=job_title,
            phone=phone,
            is_active=is_active,
        )
        self.db.add(user)
        if commit:
            self.db.commit()
            self.db.refresh(user)
        else:
            self.db.flush()
        return user

    def update(self, user: User, **fields: Any) -> User:
        """Update permitted profile and role fields on an existing User."""
        for key, value in fields.items():
            if key in _ALLOWED_UPDATE_FIELDS:
                setattr(user, key, value)
        self.db.commit()
        self.db.refresh(user)
        return user

    def update_status(self, user: User, is_active: bool) -> User:
        """Activate or deactivate an existing User account."""
        user.is_active = is_active
        self.db.commit()
        self.db.refresh(user)
        return user
