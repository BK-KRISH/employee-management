"""Employee management and profile API endpoints."""

from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, get_db, require_admin
from app.models.user import User, UserRole
from app.schemas.common import MessageResponse
from app.schemas.user import (
    UserCreate,
    UserListResponse,
    UserPasswordUpdate,
    UserResponse,
    UserStatusUpdate,
    UserUpdate,
)
from app.services.user_service import UserService

router = APIRouter(prefix="/employees", tags=["Employees"])


def _client_ip(request: Request) -> str | None:
    return request.client.host if request.client else None


@router.get("", response_model=UserListResponse, summary="List Employees")
def list_employees(
    role: UserRole | None = None,
    is_active: bool | None = None,
    department: str | None = None,
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserListResponse:
    """List employees with pagination and role-scoped visibility."""
    service = UserService(db)
    items, total = service.list_employees(
        current_user,
        role=role,
        is_active=is_active,
        department=department,
        limit=limit,
        offset=offset,
    )
    return UserListResponse(items=items, total=total, limit=limit, offset=offset)


@router.post(
    "",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create Employee",
)
def create_employee(
    payload: UserCreate,
    request: Request,
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> User:
    """Create a new employee account (Admin only)."""
    service = UserService(db)
    return service.create_employee(
        current_user,
        payload,
        ip_address=_client_ip(request),
    )


@router.patch(
    "/me/password",
    response_model=MessageResponse,
    summary="Change Own Password",
)
def change_own_password(
    payload: UserPasswordUpdate,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    """Change the authenticated user's password."""
    service = UserService(db)
    service.change_password(
        current_user,
        payload,
        ip_address=_client_ip(request),
    )
    return MessageResponse(message="Password updated successfully.")


@router.get("/{employee_id}", response_model=UserResponse, summary="Get Employee")
def get_employee(
    employee_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> User:
    """Retrieve an employee's details."""
    service = UserService(db)
    return service.get_employee_by_id(current_user, employee_id)


@router.patch("/{employee_id}", response_model=UserResponse, summary="Update Employee")
def update_employee(
    employee_id: UUID,
    payload: UserUpdate,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> User:
    """Update employee profile or role (Admin) or own profile (non-Admin)."""
    service = UserService(db)
    return service.update_employee(
        current_user,
        employee_id,
        payload,
        ip_address=_client_ip(request),
    )


@router.patch(
    "/{employee_id}/status",
    response_model=UserResponse,
    summary="Update Employee Active Status",
)
def update_employee_status(
    employee_id: UUID,
    payload: UserStatusUpdate,
    request: Request,
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> User:
    """Activate or deactivate an employee account (Admin only)."""
    service = UserService(db)
    return service.set_employee_status(
        current_user,
        employee_id,
        payload.is_active,
        ip_address=_client_ip(request),
    )
