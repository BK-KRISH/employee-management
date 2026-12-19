"""Project management and team membership API endpoints."""

from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.orm import Session

from app.core.dependencies import (
    get_current_user,
    get_db,
    require_admin,
    require_manager_or_admin,
)
from app.models.activity_log import ActivityLog
from app.models.project import Project, ProjectApprovalStatus, ProjectStatus
from app.models.project_member import ProjectMember
from app.models.user import User
from app.schemas.activity_log import ActivityLogResponse
from app.schemas.common import MessageResponse
from app.schemas.project import (
    ProjectCreate,
    ProjectListResponse,
    ProjectRejectRequest,
    ProjectResponse,
    ProjectUpdate,
)
from app.schemas.project_member import ProjectMemberCreate, ProjectMemberResponse
from app.services.project_service import ProjectService

router = APIRouter(prefix="/projects", tags=["Projects"])


def _client_ip(request: Request) -> str | None:
    return request.client.host if request.client else None


def _to_project_response(project: Project, progress: float) -> ProjectResponse:
    base = ProjectResponse.model_validate(project)
    return base.model_copy(update={"progress_percentage": progress})


@router.get("", response_model=ProjectListResponse, summary="List Projects")
def list_projects(
    status_filter: ProjectStatus | None = Query(default=None, alias="status"),
    approval_status: ProjectApprovalStatus | None = None,
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProjectListResponse:
    """List projects scoped by user role with computed progress."""
    service = ProjectService(db)
    rows, total = service.list_projects(
        current_user,
        status=status_filter,
        approval_status=approval_status,
        limit=limit,
        offset=offset,
    )
    items = [_to_project_response(proj, progress) for proj, progress in rows]
    return ProjectListResponse(items=items, total=total, limit=limit, offset=offset)


@router.get(
    "/pending",
    response_model=ProjectListResponse,
    summary="List Pending Project Proposals",
)
def list_pending_projects(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ProjectListResponse:
    """List project proposals awaiting Admin approval."""
    service = ProjectService(db)
    rows, total = service.list_projects(
        current_user,
        approval_status=ProjectApprovalStatus.PENDING,
        limit=limit,
        offset=offset,
    )
    items = [_to_project_response(proj, progress) for proj, progress in rows]
    return ProjectListResponse(items=items, total=total, limit=limit, offset=offset)


@router.post(
    "",
    response_model=ProjectResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create Project",
)
def create_project(
    payload: ProjectCreate,
    request: Request,
    current_user: User = Depends(require_manager_or_admin),
    db: Session = Depends(get_db),
) -> ProjectResponse:
    """Create a new project (Admin or Manager)."""
    service = ProjectService(db)
    project = service.create_project(
        current_user,
        payload,
        ip_address=_client_ip(request),
    )
    return _to_project_response(project, 0.0)


@router.get("/{project_id}", response_model=ProjectResponse, summary="Get Project")
def get_project(
    project_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProjectResponse:
    """Get project details and dynamic progress."""
    service = ProjectService(db)
    project, progress = service.get_project(current_user, project_id)
    return _to_project_response(project, progress)


@router.post(
    "/{project_id}/approve",
    response_model=ProjectResponse,
    summary="Approve Project Proposal",
)
def approve_project(
    project_id: UUID,
    request: Request,
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ProjectResponse:
    """Approve a pending project proposal (Admin only)."""
    service = ProjectService(db)
    project = service.approve_project(
        current_user,
        project_id,
        ip_address=_client_ip(request),
    )
    progress = service.calculate_progress(project.id)
    return _to_project_response(project, progress)


@router.post(
    "/{project_id}/reject",
    response_model=ProjectResponse,
    summary="Reject Project Proposal",
)
def reject_project(
    project_id: UUID,
    payload: ProjectRejectRequest,
    request: Request,
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ProjectResponse:
    """Reject a project proposal with a reason (Admin only)."""
    service = ProjectService(db)
    project = service.reject_project(
        current_user,
        project_id,
        payload.rejection_reason,
        ip_address=_client_ip(request),
    )
    progress = service.calculate_progress(project.id)
    return _to_project_response(project, progress)


@router.get(
    "/{project_id}/approvals",
    response_model=list[ActivityLogResponse],
    summary="Get Project Approval History",
)
def get_project_approval_history(
    project_id: UUID,
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> list[ActivityLog]:
    """Retrieve approval audit history for a project (Admin only)."""
    service = ProjectService(db)
    return service.get_approval_history(current_user, project_id)


@router.patch("/{project_id}", response_model=ProjectResponse, summary="Update Project")
def update_project(
    project_id: UUID,
    payload: ProjectUpdate,
    request: Request,
    current_user: User = Depends(require_manager_or_admin),
    db: Session = Depends(get_db),
) -> ProjectResponse:
    """Update project metadata (Admin or owning Manager)."""
    service = ProjectService(db)
    project = service.update_project(
        current_user,
        project_id,
        payload,
        ip_address=_client_ip(request),
    )
    progress = service.calculate_progress(project.id)
    return _to_project_response(project, progress)


@router.delete("/{project_id}", response_model=MessageResponse, summary="Delete Project")
def delete_project(
    project_id: UUID,
    request: Request,
    current_user: User = Depends(require_manager_or_admin),
    db: Session = Depends(get_db),
) -> MessageResponse:
    """Soft-delete a project (Admin or owning Manager)."""
    service = ProjectService(db)
    service.soft_delete_project(
        current_user,
        project_id,
        ip_address=_client_ip(request),
    )
    return MessageResponse(message="Project deleted successfully.")


@router.get(
    "/{project_id}/members",
    response_model=list[ProjectMemberResponse],
    summary="List Project Members",
)
def list_project_members(
    project_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ProjectMember]:
    """List members assigned to a project for authorized viewers."""
    service = ProjectService(db)
    return service.list_members(current_user, project_id)


@router.post(
    "/{project_id}/members",
    response_model=ProjectMemberResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Add Project Member",
)
def add_project_member(
    project_id: UUID,
    payload: ProjectMemberCreate,
    request: Request,
    current_user: User = Depends(require_manager_or_admin),
    db: Session = Depends(get_db),
) -> ProjectMember:
    """Assign an active employee to a project (Admin or owning Manager)."""
    service = ProjectService(db)
    return service.add_member(
        current_user,
        project_id,
        payload.user_id,
        ip_address=_client_ip(request),
    )


@router.delete(
    "/{project_id}/members/{user_id}",
    response_model=MessageResponse,
    summary="Remove Project Member",
)
def remove_project_member(
    project_id: UUID,
    user_id: UUID,
    request: Request,
    current_user: User = Depends(require_manager_or_admin),
    db: Session = Depends(get_db),
) -> MessageResponse:
    """Remove an employee from a project (Admin or owning Manager)."""
    service = ProjectService(db)
    service.remove_member(
        current_user,
        project_id,
        user_id,
        ip_address=_client_ip(request),
    )
    return MessageResponse(message="Project member removed successfully.")
