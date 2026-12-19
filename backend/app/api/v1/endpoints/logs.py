"""Read-only activity logs API endpoint."""

from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, get_db
from app.models.user import User
from app.schemas.activity_log import ActivityLogListResponse
from app.services.activity_log_service import ActivityLogService

router = APIRouter(prefix="/logs", tags=["Activity Logs"])


@router.get("", response_model=ActivityLogListResponse, summary="List Activity Logs")
def list_activity_logs(
    actor_id: UUID | None = None,
    action: str | None = None,
    entity_type: str | None = None,
    start_date: datetime | None = None,
    end_date: datetime | None = None,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ActivityLogListResponse:
    """Return paginated, role-scoped audit activity logs (read-only)."""
    service = ActivityLogService(db)
    items, total = service.list_logs(
        current_user,
        actor_id=actor_id,
        action=action,
        entity_type=entity_type,
        start_date=start_date,
        end_date=end_date,
        limit=limit,
        offset=offset,
    )
    return ActivityLogListResponse(items=items, total=total, limit=limit, offset=offset)
