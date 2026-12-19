"""ORM models package.

Importing this package registers all SQLAlchemy models with Base.metadata
for Alembic migration discovery.
"""

from app.models.activity_log import ActivityLog
from app.models.leave_request import LeaveRequest, LeaveStatus
from app.models.project import Project, ProjectApprovalStatus, ProjectPriority, ProjectStatus
from app.models.project_member import ProjectMember
from app.models.refresh_token import RefreshToken
from app.models.task import Task, TaskPriority, TaskStatus
from app.models.user import User, UserRole

__all__ = [
    "ActivityLog",
    "LeaveRequest",
    "LeaveStatus",
    "Project",
    "ProjectApprovalStatus",
    "ProjectMember",
    "ProjectPriority",
    "ProjectStatus",
    "RefreshToken",
    "Task",
    "TaskPriority",
    "TaskStatus",
    "User",
    "UserRole",
]
