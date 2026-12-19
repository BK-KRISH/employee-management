"""Pydantic v2 schemas for role-aware dashboard summaries."""

from pydantic import BaseModel, Field


class AdminDashboardSummary(BaseModel):
    """Organization-wide KPIs for Admin users."""

    total_active_employees: int = Field(..., ge=0)
    total_projects: int = Field(..., ge=0)
    active_projects: int = Field(..., ge=0)
    completed_projects: int = Field(..., ge=0)
    total_active_tasks: int = Field(..., ge=0)
    completed_tasks: int = Field(..., ge=0)


class ManagerDashboardSummary(BaseModel):
    """Project and task KPIs scoped to projects owned by a Manager."""

    owned_projects: int = Field(..., ge=0)
    active_projects: int = Field(..., ge=0)
    completed_projects: int = Field(..., ge=0)
    total_tasks_in_owned_projects: int = Field(..., ge=0)
    pending_tasks: int = Field(..., ge=0)
    completed_tasks: int = Field(..., ge=0)


class EmployeeDashboardSummary(BaseModel):
    """Personal task and project KPIs for an Employee."""

    assigned_tasks: int = Field(..., ge=0)
    tasks_by_status: dict[str, int] = Field(default_factory=dict)
    overdue_tasks: int = Field(..., ge=0)
    completed_tasks: int = Field(..., ge=0)
    member_projects: int = Field(..., ge=0)
