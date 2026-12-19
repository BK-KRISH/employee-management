"""Pydantic v2 schemas for User / Employee resources."""

from datetime import datetime
from uuid import UUID

from pydantic import EmailStr, Field, model_validator

from app.models.user import UserRole
from app.schemas.common import ORMBaseSchema, PaginatedResponse, StrictInputSchema


class UserCreate(StrictInputSchema):
    """Payload for creating a new employee account (Admin only)."""

    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)
    full_name: str = Field(..., min_length=2, max_length=255)
    role: UserRole = Field(default=UserRole.EMPLOYEE)
    department: str | None = Field(default=None, max_length=120)
    job_title: str | None = Field(default=None, max_length=120)
    phone: str | None = Field(default=None, max_length=32)


class UserUpdate(StrictInputSchema):
    """Payload for updating employee details."""

    full_name: str | None = Field(default=None, min_length=2, max_length=255)
    role: UserRole | None = None
    department: str | None = Field(default=None, max_length=120)
    job_title: str | None = Field(default=None, max_length=120)
    phone: str | None = Field(default=None, max_length=32)


class UserStatusUpdate(StrictInputSchema):
    """Payload for activating or deactivating an employee account."""

    is_active: bool


class UserPasswordUpdate(StrictInputSchema):
    """Payload for changing the authenticated user's password."""

    current_password: str = Field(..., min_length=1, max_length=128)
    new_password: str = Field(..., min_length=8, max_length=128)

    @model_validator(mode="after")
    def validate_password_change(self) -> "UserPasswordUpdate":
        """Ensure the new password differs from the current password."""
        if self.new_password == self.current_password:
            raise ValueError("new_password must be different from current_password")
        return self


class UserSummary(ORMBaseSchema):
    """Compact user representation for nested project/task responses."""

    id: UUID
    email: EmailStr
    full_name: str
    role: UserRole
    department: str | None = None
    job_title: str | None = None


class UserResponse(ORMBaseSchema):
    """Public employee representation; never exposes password_hash."""

    id: UUID
    email: EmailStr
    full_name: str
    role: UserRole
    department: str | None = None
    job_title: str | None = None
    phone: str | None = None
    is_active: bool
    created_at: datetime
    updated_at: datetime


class UserListResponse(PaginatedResponse[UserResponse]):
    """Paginated list of employee records."""
