"""Service layer for employee management and profile operations."""

from uuid import UUID

from sqlalchemy.orm import Session

from app.core.exceptions import (
    AuthenticationError,
    AuthorizationError,
    BusinessValidationError,
    ConflictError,
    NotFoundError,
)
from app.models.user import User, UserRole
from app.repositories.refresh_token_repository import RefreshTokenRepository
from app.repositories.user_repository import UserRepository
from app.schemas.user import UserCreate, UserPasswordUpdate, UserUpdate
from app.services.activity_log_service import ActivityLogService
from app.services.auth_service import hash_password, verify_password


class UserService:
    """Enforces RBAC and business rules for employee operations."""

    def __init__(self, db: Session) -> None:
        self.db = db
        self.user_repo = UserRepository(db)
        self.token_repo = RefreshTokenRepository(db)
        self.activity_service = ActivityLogService(db)

    def create_employee(
        self,
        actor: User,
        payload: UserCreate,
        *,
        ip_address: str | None = None,
    ) -> User:
        """Create a new employee account (Admin only)."""
        if actor.role != UserRole.ADMIN:
            raise AuthorizationError("Only administrators can create employee accounts.")

        existing = self.user_repo.get_by_email(payload.email)
        if existing is not None:
            raise ConflictError("An employee with this email already exists.")

        user = self.user_repo.create(
            email=payload.email,
            password_hash=hash_password(payload.password),
            full_name=payload.full_name,
            role=payload.role,
            department=payload.department,
            job_title=payload.job_title,
            phone=payload.phone,
            is_active=True,
        )
        self.activity_service.log_event(
            actor_id=actor.id,
            action="USER_CREATED",
            entity_type="user",
            entity_id=user.id,
            details={"email": user.email, "role": user.role.value},
            ip_address=ip_address,
        )
        return user

    def get_employee_by_id(self, actor: User, user_id: UUID) -> User:
        """Retrieve an employee by ID respecting role visibility."""
        target = self.user_repo.get_by_id(user_id)
        if target is None:
            raise NotFoundError("Employee not found.")

        if actor.role != UserRole.ADMIN and not target.is_active and actor.id != target.id:
            raise NotFoundError("Employee not found.")
        return target

    def get_employee_by_email(self, actor: User, email: str) -> User:
        """Retrieve an employee by email (Admin and Manager)."""
        if actor.role not in (UserRole.ADMIN, UserRole.MANAGER):
            raise AuthorizationError("Insufficient permissions to search by email.")

        target = self.user_repo.get_by_email(email)
        if target is None:
            raise NotFoundError("Employee not found.")
        if actor.role == UserRole.MANAGER and not target.is_active:
            raise NotFoundError("Employee not found.")
        return target

    def list_employees(
        self,
        actor: User,
        *,
        role: UserRole | None = None,
        is_active: bool | None = None,
        department: str | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[User], int]:
        """List employees with pagination and role-based active filtering."""
        effective_active = is_active if actor.role == UserRole.ADMIN else True
        return self.user_repo.get_all(
            role=role,
            is_active=effective_active,
            department=department,
            limit=limit,
            offset=offset,
        )

    def update_employee(
        self,
        actor: User,
        user_id: UUID,
        payload: UserUpdate,
        *,
        ip_address: str | None = None,
    ) -> User:
        """Update permitted employee fields; prevent unauthorized role changes."""
        target = self.user_repo.get_by_id(user_id)
        if target is None:
            raise NotFoundError("Employee not found.")

        is_admin = actor.role == UserRole.ADMIN
        if not is_admin and actor.id != target.id:
            raise AuthorizationError("You can only update your own profile.")

        updates = payload.model_dump(exclude_unset=True)
        if not is_admin and "role" in updates and updates["role"] != target.role:
            raise AuthorizationError("Only administrators can modify user roles.")

        if not is_admin:
            updates.pop("role", None)

        updated = self.user_repo.update(target, **updates)
        self.activity_service.log_event(
            actor_id=actor.id,
            action="USER_UPDATED",
            entity_type="user",
            entity_id=updated.id,
            details={"updated_fields": sorted(updates.keys())},
            ip_address=ip_address,
        )
        return updated

    def set_employee_status(
        self,
        actor: User,
        user_id: UUID,
        is_active: bool,
        *,
        ip_address: str | None = None,
    ) -> User:
        """Activate or deactivate an employee account (Admin only)."""
        if actor.role != UserRole.ADMIN:
            raise AuthorizationError("Only administrators can change employee status.")

        target = self.user_repo.get_by_id(user_id)
        if target is None:
            raise NotFoundError("Employee not found.")
        if target.id == actor.id and not is_active:
            raise BusinessValidationError("Administrators cannot deactivate their own account.")

        updated = self.user_repo.update_status(target, is_active)
        if not is_active:
            self.token_repo.revoke_all_for_user(updated.id)

        self.activity_service.log_event(
            actor_id=actor.id,
            action="USER_STATUS_UPDATED",
            entity_type="user",
            entity_id=updated.id,
            details={"is_active": is_active},
            ip_address=ip_address,
        )
        return updated

    def change_password(
        self,
        actor: User,
        payload: UserPasswordUpdate,
        *,
        ip_address: str | None = None,
    ) -> None:
        """Change the authenticated user's password and revoke existing refresh tokens."""
        if not actor.is_active:
            raise AuthenticationError("User account is inactive.")
        if not verify_password(payload.current_password, actor.password_hash):
            raise AuthenticationError("Current password is incorrect.")

        actor.password_hash = hash_password(payload.new_password)
        self.db.commit()
        self.db.refresh(actor)
        self.token_repo.revoke_all_for_user(actor.id)

        self.activity_service.log_event(
            actor_id=actor.id,
            action="PASSWORD_CHANGED",
            entity_type="user",
            entity_id=actor.id,
            ip_address=ip_address,
        )
