"""Task management, assignment, and workflow API endpoints."""

from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.orm import Session

from app.core.dependencies import (
    get_current_user,
    get_db,
    require_manager_or_admin,
)
from app.models.activity_log import ActivityLog
from app.models.task import Task, TaskPriority, TaskStatus
from app.models.user import User
from app.schemas.activity_log import ActivityLogResponse
from app.schemas.common import MessageResponse
from app.schemas.task import (
    TaskCreate,
    TaskListResponse,
    TaskReassignRequest,
    TaskResponse,
    TaskStatusUpdate,
    TaskUpdate,
)
from app.services.task_service import TaskService

router = APIRouter(tags=["Tasks"])


def _client_ip(request: Request) -> str | None:
    return request.client.host if request.client else None


@router.get(
    "/projects/{project_id}/tasks",
    response_model=TaskListResponse,
    summary="List Project Tasks",
)
def list_project_tasks(
    project_id: UUID,
    status_filter: TaskStatus | None = Query(default=None, alias="status"),
    priority: TaskPriority | None = None,
    assignee_id: UUID | None = None,
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TaskListResponse:
    """List active tasks in a project for authorized viewers."""
    service = TaskService(db)
    items, total = service.list_project_tasks(
        current_user,
        project_id,
        status=status_filter,
        priority=priority,
        assignee_id=assignee_id,
        limit=limit,
        offset=offset,
    )
    return TaskListResponse(items=items, total=total, limit=limit, offset=offset)


@router.post(
    "/projects/{project_id}/tasks",
    response_model=TaskResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create Task",
)
def create_task(
    project_id: UUID,
    payload: TaskCreate,
    request: Request,
    current_user: User = Depends(require_manager_or_admin),
    db: Session = Depends(get_db),
) -> Task:
    """Create a task under a project (Admin or owning Manager)."""
    service = TaskService(db)
    return service.create_task(
        current_user,
        project_id,
        payload,
        ip_address=_client_ip(request),
    )


@router.get(
    "/tasks/my",
    response_model=TaskListResponse,
    summary="List My Assigned Tasks",
)
def list_my_tasks(
    status_filter: TaskStatus | None = Query(default=None, alias="status"),
    priority: TaskPriority | None = None,
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TaskListResponse:
    """List active tasks assigned to the authenticated user."""
    service = TaskService(db)
    items, total = service.list_my_tasks(
        current_user,
        status=status_filter,
        priority=priority,
        limit=limit,
        offset=offset,
    )
    return TaskListResponse(items=items, total=total, limit=limit, offset=offset)


@router.get("/tasks/{task_id}", response_model=TaskResponse, summary="Get Task")
def get_task(
    task_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Task:
    """Retrieve task details for authorized project members."""
    service = TaskService(db)
    return service.get_task(current_user, task_id)


@router.patch("/tasks/{task_id}", response_model=TaskResponse, summary="Update Task")
def update_task(
    task_id: UUID,
    payload: TaskUpdate,
    request: Request,
    current_user: User = Depends(require_manager_or_admin),
    db: Session = Depends(get_db),
) -> Task:
    """Update task details or assignee (Admin or owning Manager)."""
    service = TaskService(db)
    return service.update_task(
        current_user,
        task_id,
        payload,
        ip_address=_client_ip(request),
    )


@router.patch(
    "/tasks/{task_id}/status",
    response_model=TaskResponse,
    summary="Update Task Status",
)
def update_task_status(
    task_id: UUID,
    payload: TaskStatusUpdate,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Task:
    """Transition task workflow status (Admin, owning Manager, or Assignee)."""
    service = TaskService(db)
    return service.update_task_status(
        current_user,
        task_id,
        payload.status,
        ip_address=_client_ip(request),
    )


@router.delete("/tasks/{task_id}", response_model=MessageResponse, summary="Delete Task")
def delete_task(
    task_id: UUID,
    request: Request,
    current_user: User = Depends(require_manager_or_admin),
    db: Session = Depends(get_db),
) -> MessageResponse:
    """Soft-delete a task (Admin or owning Manager)."""
    service = TaskService(db)
    service.soft_delete_task(
        current_user,
        task_id,
        ip_address=_client_ip(request),
    )
    return MessageResponse(message="Task deleted successfully.")


@router.post(
    "/tasks/{task_id}/reassign",
    response_model=TaskResponse,
    summary="Reassign Task",
)
def reassign_task(
    task_id: UUID,
    payload: TaskReassignRequest,
    request: Request,
    current_user: User = Depends(require_manager_or_admin),
    db: Session = Depends(get_db),
) -> Task:
    """Reassign a task to another active project employee (Admin or owning Manager)."""
    service = TaskService(db)
    return service.reassign_task(
        current_user,
        task_id,
        payload,
        ip_address=_client_ip(request),
    )


@router.get(
    "/tasks/{task_id}/assignments",
    response_model=list[ActivityLogResponse],
    summary="Get Task Assignment History",
)
def get_task_assignment_history(
    task_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ActivityLog]:
    """Retrieve task creation and reassignment history."""
    service = TaskService(db)
    return service.get_assignment_history(current_user, task_id)
