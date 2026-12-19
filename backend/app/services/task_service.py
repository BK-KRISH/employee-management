"""Service layer for task management, assignment, and workflow transitions."""

from uuid import UUID

from sqlalchemy.orm import Session

from app.core.exceptions import (
    AuthorizationError,
    BusinessValidationError,
    NotFoundError,
)
from app.models.activity_log import ActivityLog
from app.models.project import Project, ProjectApprovalStatus
from app.models.task import Task, TaskPriority, TaskStatus
from app.models.user import User, UserRole
from app.repositories.activity_log_repository import ActivityLogRepository
from app.repositories.project_member_repository import ProjectMemberRepository
from app.repositories.project_repository import ProjectRepository
from app.repositories.task_repository import TaskRepository
from app.repositories.user_repository import UserRepository
from app.schemas.task import TaskCreate, TaskReassignRequest, TaskUpdate
from app.services.activity_log_service import ActivityLogService

_ASSIGNMENT_ACTIONS = frozenset({"TASK_CREATED", "TASK_REASSIGNED"})

_ALLOWED_TRANSITIONS: dict[TaskStatus, frozenset[TaskStatus]] = {
    TaskStatus.TODO: frozenset({TaskStatus.TODO, TaskStatus.IN_PROGRESS}),
    TaskStatus.IN_PROGRESS: frozenset({TaskStatus.IN_PROGRESS, TaskStatus.IN_REVIEW, TaskStatus.TODO}),
    TaskStatus.IN_REVIEW: frozenset({TaskStatus.IN_REVIEW, TaskStatus.DONE, TaskStatus.IN_PROGRESS}),
    TaskStatus.DONE: frozenset({TaskStatus.DONE, TaskStatus.IN_REVIEW}),
}


class TaskService:
    """Enforces task RBAC, assignee membership validation, and workflow rules."""

    def __init__(self, db: Session) -> None:
        self.db = db
        self.task_repo = TaskRepository(db)
        self.project_repo = ProjectRepository(db)
        self.member_repo = ProjectMemberRepository(db)
        self.user_repo = UserRepository(db)
        self.log_repo = ActivityLogRepository(db)
        self.activity_service = ActivityLogService(db)

    def _get_active_project_or_404(self, project_id: UUID) -> Project:
        project = self.project_repo.get_by_id(project_id)
        if project is None:
            raise NotFoundError("Project not found.")
        return project

    def _get_active_task_or_404(self, task_id: UUID) -> Task:
        task = self.task_repo.get_by_id(task_id)
        if task is None:
            raise NotFoundError("Task not found.")
        return task

    def _ensure_project_manage_access(self, actor: User, project: Project) -> None:
        if actor.role == UserRole.ADMIN:
            return
        if actor.role == UserRole.MANAGER and (
            project.manager_id == actor.id or project.backup_manager_id == actor.id
        ):
            if project.approval_status != ProjectApprovalStatus.APPROVED:
                raise BusinessValidationError(
                    "Project must be approved before managing tasks."
                )
            return
        raise AuthorizationError("You do not have permission to manage tasks in this project.")

    def _ensure_project_view_access(self, actor: User, project: Project) -> None:
        if actor.role == UserRole.ADMIN:
            return
        if actor.role == UserRole.MANAGER and (
            project.manager_id == actor.id or project.backup_manager_id == actor.id
        ):
            return
        if actor.role == UserRole.EMPLOYEE:
            membership = self.member_repo.get_by_project_and_user(project.id, actor.id)
            if membership is not None:
                return
        raise AuthorizationError("You do not have permission to view tasks in this project.")

    def _validate_assignee(self, project: Project, assignee_id: UUID | None) -> None:
        if assignee_id is None:
            return
        assignee = self.user_repo.get_by_id(assignee_id)
        if assignee is None or not assignee.is_active:
            raise BusinessValidationError("Task assignee must be an active user.")
        if assignee.id in (project.manager_id, project.backup_manager_id):
            return
        membership = self.member_repo.get_by_project_and_user(project.id, assignee.id)
        if membership is None:
            raise BusinessValidationError("Assignee must be a member of the project.")

    def create_task(
        self,
        actor: User,
        project_id: UUID,
        payload: TaskCreate,
        *,
        ip_address: str | None = None,
    ) -> Task:
        """Create a task under a project (Admin or owning Manager)."""
        project = self._get_active_project_or_404(project_id)
        self._ensure_project_manage_access(actor, project)
        self._validate_assignee(project, payload.assignee_id)

        task = self.task_repo.create(
            project_id=project.id,
            title=payload.title,
            description=payload.description,
            status=payload.status,
            priority=payload.priority,
            due_date=payload.due_date,
            assignee_id=payload.assignee_id,
            created_by=actor.id,
        )
        self.activity_service.log_event(
            actor_id=actor.id,
            action="TASK_CREATED",
            entity_type="task",
            entity_id=task.id,
            details={
                "project_id": str(project.id),
                "title": task.title,
                "assignee_id": str(task.assignee_id) if task.assignee_id else None,
            },
            ip_address=ip_address,
        )
        return task

    def get_task(self, actor: User, task_id: UUID) -> Task:
        """Retrieve a task if the actor can access its project."""
        task = self._get_active_task_or_404(task_id)
        project = self._get_active_project_or_404(task.project_id)
        self._ensure_project_view_access(actor, project)
        return task

    def list_project_tasks(
        self,
        actor: User,
        project_id: UUID,
        *,
        status: TaskStatus | None = None,
        priority: TaskPriority | None = None,
        assignee_id: UUID | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[Task], int]:
        """List active tasks in a project for authorized viewers."""
        project = self._get_active_project_or_404(project_id)
        self._ensure_project_view_access(actor, project)
        return self.task_repo.get_by_project(
            project.id,
            status=status,
            priority=priority,
            assignee_id=assignee_id,
            limit=limit,
            offset=offset,
        )

    def list_my_tasks(
        self,
        actor: User,
        *,
        status: TaskStatus | None = None,
        priority: TaskPriority | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[Task], int]:
        """List active tasks assigned to the current user."""
        return self.task_repo.get_assigned_tasks(
            actor.id,
            status=status,
            priority=priority,
            limit=limit,
            offset=offset,
        )

    def update_task(
        self,
        actor: User,
        task_id: UUID,
        payload: TaskUpdate,
        *,
        ip_address: str | None = None,
    ) -> Task:
        """Update task details and/or assignee (Admin or owning Manager)."""
        task = self._get_active_task_or_404(task_id)
        project = self._get_active_project_or_404(task.project_id)
        self._ensure_project_manage_access(actor, project)

        updates = payload.model_dump(exclude_unset=True)
        if "assignee_id" in updates:
            self._validate_assignee(project, updates["assignee_id"])

        updated = self.task_repo.update(task, **updates)
        self.activity_service.log_event(
            actor_id=actor.id,
            action="TASK_UPDATED",
            entity_type="task",
            entity_id=updated.id,
            details={"updated_fields": sorted(updates.keys())},
            ip_address=ip_address,
        )
        return updated

    def update_task_status(
        self,
        actor: User,
        task_id: UUID,
        new_status: TaskStatus,
        *,
        ip_address: str | None = None,
    ) -> Task:
        """Transition task status for Admin, owning Manager, or assigned Employee."""
        task = self._get_active_task_or_404(task_id)
        project = self._get_active_project_or_404(task.project_id)

        is_admin_or_owner = (
            actor.role == UserRole.ADMIN
            or (
                actor.role == UserRole.MANAGER
                and (
                    project.manager_id == actor.id
                    or project.backup_manager_id == actor.id
                )
            )
        )
        is_assignee = actor.role == UserRole.EMPLOYEE and task.assignee_id == actor.id

        if not (is_admin_or_owner or is_assignee):
            raise AuthorizationError("You do not have permission to update this task's status.")

        if not is_admin_or_owner and new_status not in _ALLOWED_TRANSITIONS[task.status]:
            raise BusinessValidationError(
                f"Invalid task status transition from '{task.status.value}' to '{new_status.value}'."
            )

        previous_status = task.status.value
        updated = self.task_repo.update_status(task, new_status)
        self.activity_service.log_event(
            actor_id=actor.id,
            action="TASK_STATUS_UPDATED",
            entity_type="task",
            entity_id=updated.id,
            details={"from": previous_status, "to": updated.status.value},
            ip_address=ip_address,
        )
        return updated

    def soft_delete_task(
        self,
        actor: User,
        task_id: UUID,
        *,
        ip_address: str | None = None,
    ) -> Task:
        """Soft-delete a task (Admin or owning Manager)."""
        task = self._get_active_task_or_404(task_id)
        project = self._get_active_project_or_404(task.project_id)
        self._ensure_project_manage_access(actor, project)

        deleted = self.task_repo.soft_delete(task)
        self.activity_service.log_event(
            actor_id=actor.id,
            action="TASK_DELETED",
            entity_type="task",
            entity_id=deleted.id,
            details={"project_id": str(deleted.project_id), "title": deleted.title},
            ip_address=ip_address,
        )
        return deleted

    def _validate_reassignment_assignee(self, project: Project, assignee_id: UUID) -> User:
        assignee = self.user_repo.get_by_id(assignee_id)
        if assignee is None or not assignee.is_active:
            raise BusinessValidationError("New assignee must be an active employee.")
        if assignee.role != UserRole.EMPLOYEE:
            raise BusinessValidationError("New assignee must have the Employee role.")
        membership = self.member_repo.get_by_project_and_user(project.id, assignee.id)
        if membership is None:
            raise BusinessValidationError(
                "New assignee must be a member of the task's project."
            )
        return assignee

    def reassign_task(
        self,
        actor: User,
        task_id: UUID,
        payload: TaskReassignRequest,
        *,
        ip_address: str | None = None,
    ) -> Task:
        """Reassign a task to another active project employee and record history."""
        task = self._get_active_task_or_404(task_id)
        project = self._get_active_project_or_404(task.project_id)
        self._ensure_project_manage_access(actor, project)

        if payload.assignee_id == task.assignee_id:
            raise BusinessValidationError(
                "Task is already assigned to this employee."
            )

        self._validate_reassignment_assignee(project, payload.assignee_id)

        previous_assignee_id = task.assignee_id
        updated = self.task_repo.update(task, assignee_id=payload.assignee_id)
        self.activity_service.log_event(
            actor_id=actor.id,
            action="TASK_REASSIGNED",
            entity_type="task",
            entity_id=updated.id,
            details={
                "project_id": str(project.id),
                "previous_assignee_id": str(previous_assignee_id)
                if previous_assignee_id
                else None,
                "new_assignee_id": str(updated.assignee_id),
                "reason": payload.reason,
            },
            ip_address=ip_address,
        )
        return updated

    def get_assignment_history(self, actor: User, task_id: UUID) -> list[ActivityLog]:
        """Return task creation and reassignment audit entries."""
        task = self._get_active_task_or_404(task_id)
        project = self._get_active_project_or_404(task.project_id)
        self._ensure_project_view_access(actor, project)

        logs, _ = self.log_repo.get_by_entity("task", task.id, limit=200)
        return [entry for entry in logs if entry.action in _ASSIGNMENT_ACTIONS]
