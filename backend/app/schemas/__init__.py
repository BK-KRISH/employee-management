"""Pydantic v2 schemas package."""

from app.schemas.activity_log import ActivityLogListResponse, ActivityLogResponse
from app.schemas.auth import (
    CurrentUserResponse,
    LoginRequest,
    TokenResponse,
)
from app.schemas.common import (
    MessageResponse,
    ORMBaseSchema,
    PaginatedResponse,
    StrictInputSchema,
)
from app.schemas.dashboard import (
    AdminDashboardSummary,
    EmployeeDashboardSummary,
    ManagerDashboardSummary,
)
from app.schemas.leave_request import (
    LeaveCoverageTaskResponse,
    LeaveOverrideRequest,
    LeaveRequestCreate,
    LeaveRequestListResponse,
    LeaveRequestResponse,
    LeaveReviewRequest,
)
from app.schemas.project import (
    ProjectCreate,
    ProjectListResponse,
    ProjectRejectRequest,
    ProjectResponse,
    ProjectUpdate,
)
from app.schemas.project_member import ProjectMemberCreate, ProjectMemberResponse
from app.schemas.task import (
    TaskCreate,
    TaskListResponse,
    TaskReassignRequest,
    TaskResponse,
    TaskStatusUpdate,
    TaskUpdate,
)
from app.schemas.user import (
    UserCreate,
    UserListResponse,
    UserPasswordUpdate,
    UserResponse,
    UserStatusUpdate,
    UserSummary,
    UserUpdate,
)

__all__ = [
    "ActivityLogListResponse",
    "ActivityLogResponse",
    "AdminDashboardSummary",
    "CurrentUserResponse",
    "EmployeeDashboardSummary",
    "LeaveCoverageTaskResponse",
    "LeaveOverrideRequest",
    "LeaveRequestCreate",
    "LeaveRequestListResponse",
    "LeaveRequestResponse",
    "LeaveReviewRequest",
    "LoginRequest",
    "ManagerDashboardSummary",
    "MessageResponse",
    "ORMBaseSchema",
    "PaginatedResponse",
    "ProjectCreate",
    "ProjectListResponse",
    "ProjectMemberCreate",
    "ProjectMemberResponse",
    "ProjectRejectRequest",
    "ProjectResponse",
    "ProjectUpdate",
    "StrictInputSchema",
    "TaskCreate",
    "TaskListResponse",
    "TaskReassignRequest",
    "TaskResponse",
    "TaskStatusUpdate",
    "TaskUpdate",
    "TokenResponse",
    "UserCreate",
    "UserListResponse",
    "UserPasswordUpdate",
    "UserResponse",
    "UserStatusUpdate",
    "UserSummary",
    "UserUpdate",
]
