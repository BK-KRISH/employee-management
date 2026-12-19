"""Leave request, review, override, and task coverage API endpoints."""

from uuid import UUID

from fastapi import APIRouter, Body, Depends, Query, Request, status
from sqlalchemy.orm import Session

from app.core.dependencies import (
    get_current_user,
    get_db,
    require_admin,
    require_manager_or_admin,
)
from app.models.activity_log import ActivityLog
from app.models.leave_request import LeaveRequest, LeaveStatus
from app.models.user import User
from app.schemas.activity_log import ActivityLogResponse
from app.schemas.leave_request import (
    LeaveCoverageTaskResponse,
    LeaveOverrideRequest,
    LeaveRequestCreate,
    LeaveRequestListResponse,
    LeaveRequestResponse,
    LeaveReviewRequest,
)
from app.services.leave_request_service import LeaveRequestService

router = APIRouter(prefix="/leaves", tags=["Leaves"])


def _client_ip(request: Request) -> str | None:
    return request.client.host if request.client else None


@router.post(
    "",
    response_model=LeaveRequestResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Submit Leave Request",
)
def submit_leave_request(
    payload: LeaveRequestCreate,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> LeaveRequest:
    """Submit a new leave request for the authenticated user."""
    service = LeaveRequestService(db)
    return service.submit_leave_request(
        current_user,
        payload,
        ip_address=_client_ip(request),
    )


@router.get(
    "/my",
    response_model=LeaveRequestListResponse,
    summary="List My Leave Requests",
)
def list_my_leave_requests(
    status_filter: LeaveStatus | None = Query(default=None, alias="status"),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> LeaveRequestListResponse:
    """List leave requests submitted by the authenticated user."""
    service = LeaveRequestService(db)
    items, total = service.list_my_leave_requests(
        current_user,
        status=status_filter,
        limit=limit,
        offset=offset,
    )
    return LeaveRequestListResponse(items=items, total=total, limit=limit, offset=offset)


@router.get(
    "/team",
    response_model=LeaveRequestListResponse,
    summary="List Reporting Team Leave Requests",
)
def list_team_leave_requests(
    status_filter: LeaveStatus | None = Query(default=None, alias="status"),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(require_manager_or_admin),
    db: Session = Depends(get_db),
) -> LeaveRequestListResponse:
    """List leave requests for employees reporting directly to the Manager."""
    service = LeaveRequestService(db)
    items, total = service.list_team_leave_requests(
        current_user,
        status=status_filter,
        limit=limit,
        offset=offset,
    )
    return LeaveRequestListResponse(items=items, total=total, limit=limit, offset=offset)


@router.get(
    "",
    response_model=LeaveRequestListResponse,
    summary="List All Leave Requests",
)
def list_all_leave_requests(
    status_filter: LeaveStatus | None = Query(default=None, alias="status"),
    employee_id: UUID | None = None,
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> LeaveRequestListResponse:
    """List all company leave requests (Admin only)."""
    service = LeaveRequestService(db)
    items, total = service.list_all_leave_requests(
        current_user,
        status=status_filter,
        employee_id=employee_id,
        limit=limit,
        offset=offset,
    )
    return LeaveRequestListResponse(items=items, total=total, limit=limit, offset=offset)


@router.get(
    "/{leave_id}",
    response_model=LeaveRequestResponse,
    summary="Get Leave Request Details",
)
def get_leave_request(
    leave_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> LeaveRequest:
    """Retrieve leave request details for the owner, reporting Manager, or Admin."""
    service = LeaveRequestService(db)
    return service.get_leave_request(current_user, leave_id)


@router.post(
    "/{leave_id}/cancel",
    response_model=LeaveRequestResponse,
    summary="Cancel Leave Request",
)
def cancel_leave_request(
    leave_id: UUID,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> LeaveRequest:
    """Cancel an eligible leave request owned by the authenticated user."""
    service = LeaveRequestService(db)
    return service.cancel_leave_request(
        current_user,
        leave_id,
        ip_address=_client_ip(request),
    )


@router.post(
    "/{leave_id}/approve",
    response_model=LeaveRequestResponse,
    summary="Approve Pending Leave Request",
)
def approve_leave_request(
    leave_id: UUID,
    request: Request,
    payload: LeaveReviewRequest | None = Body(default=None),
    current_user: User = Depends(require_manager_or_admin),
    db: Session = Depends(get_db),
) -> LeaveRequest:
    """Approve a pending leave request (reporting Manager or Admin)."""
    service = LeaveRequestService(db)
    return service.review_leave_request(
        current_user,
        leave_id,
        decision=LeaveStatus.APPROVED,
        review_comment=payload.review_comment if payload else None,
        ip_address=_client_ip(request),
    )


@router.post(
    "/{leave_id}/reject",
    response_model=LeaveRequestResponse,
    summary="Reject Pending Leave Request",
)
def reject_leave_request(
    leave_id: UUID,
    request: Request,
    payload: LeaveReviewRequest | None = Body(default=None),
    current_user: User = Depends(require_manager_or_admin),
    db: Session = Depends(get_db),
) -> LeaveRequest:
    """Reject a pending leave request (reporting Manager or Admin)."""
    service = LeaveRequestService(db)
    return service.review_leave_request(
        current_user,
        leave_id,
        decision=LeaveStatus.REJECTED,
        review_comment=payload.review_comment if payload else None,
        ip_address=_client_ip(request),
    )


@router.post(
    "/{leave_id}/override",
    response_model=LeaveRequestResponse,
    summary="Override Leave Decision",
)
def override_leave_request(
    leave_id: UUID,
    payload: LeaveOverrideRequest,
    request: Request,
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> LeaveRequest:
    """Override a previous leave decision with audit preservation (Admin only)."""
    service = LeaveRequestService(db)
    return service.override_leave_request(
        current_user,
        leave_id,
        payload,
        ip_address=_client_ip(request),
    )


@router.get(
    "/{leave_id}/history",
    response_model=list[ActivityLogResponse],
    summary="Get Leave Request Activity History",
)
def get_leave_history(
    leave_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ActivityLog]:
    """Retrieve append-only review and status history for a leave request."""
    service = LeaveRequestService(db)
    return service.get_leave_history(current_user, leave_id)


@router.get(
    "/{leave_id}/coverage-tasks",
    response_model=list[LeaveCoverageTaskResponse],
    summary="Get Leave Coverage Tasks",
)
def get_leave_coverage_tasks(
    leave_id: UUID,
    current_user: User = Depends(require_manager_or_admin),
    db: Session = Depends(get_db),
) -> list[LeaveCoverageTaskResponse]:
    """List active tasks assigned to the employee that overlap with the leave period."""
    service = LeaveRequestService(db)
    tasks = service.get_coverage_tasks(current_user, leave_id)
    results: list[LeaveCoverageTaskResponse] = []
    for task in tasks:
        item = LeaveCoverageTaskResponse.model_validate(task)
        project_name = task.project.name if task.project is not None else None
        results.append(item.model_copy(update={"project_name": project_name}))
    return results
