"""Role-aware dashboard API endpoint."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, get_db
from app.models.user import User
from app.schemas.dashboard import (
    AdminDashboardSummary,
    EmployeeDashboardSummary,
    ManagerDashboardSummary,
)
from app.services.dashboard_service import DashboardService

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


@router.get(
    "/summary",
    response_model=AdminDashboardSummary | ManagerDashboardSummary | EmployeeDashboardSummary,
    summary="Get Dashboard Summary",
)
def get_dashboard_summary(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AdminDashboardSummary | ManagerDashboardSummary | EmployeeDashboardSummary:
    """Return role-scoped KPIs for the authenticated user."""
    service = DashboardService(db)
    return service.get_summary(current_user)
