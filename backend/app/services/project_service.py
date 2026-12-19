"""Service layer for project governance, ownership, membership, and progress."""

from datetime import datetime, timezone
from uuid import UUID

from sqlalchemy.orm import Session

from app.core.exceptions import (
    AuthorizationError,
    BusinessValidationError,
    ConflictError,
    NotFoundError,
)
from app.models.activity_log import ActivityLog
from app.models.project import Project, ProjectApprovalStatus, ProjectStatus
from app.models.project_member import ProjectMember
from app.models.user import User, UserRole
from app.repositories.activity_log_repository import ActivityLogRepository
from app.repositories.project_member_repository import ProjectMemberRepository
from app.repositories.project_repository import ProjectRepository
from app.repositories.task_repository import TaskRepository
from app.repositories.user_repository import UserRepository
from app.schemas.project import ProjectCreate, ProjectUpdate
from app.services.activity_log_service import ActivityLogService

_APPROVAL_ACTIONS = frozenset(
    {"PROJECT_CREATED", "PROJECT_APPROVED", "PROJECT_REJECTED"}
)


class ProjectService:
    """Enforces project governance, Primary/Backup Manager ownership, and progress."""

    def __init__(self, db: Session) -> None:
        self.db = db
        self.project_repo = ProjectRepository(db)
        self.member_repo = ProjectMemberRepository(db)
        self.task_repo = TaskRepository(db)
        self.user_repo = UserRepository(db)
        self.log_repo = ActivityLogRepository(db)
        self.activity_service = ActivityLogService(db)

    def _get_active_project_or_404(self, project_id: UUID) -> Project:
        project = self.project_repo.get_by_id(project_id)
        if project is None:
            raise NotFoundError("Project not found.")
        return project

    @staticmethod
    def _is_assigned_manager(actor: User, project: Project) -> bool:
        return actor.role == UserRole.MANAGER and (
            project.manager_id == actor.id or project.backup_manager_id == actor.id
        )

    def _ensure_manage_access(self, actor: User, project: Project) -> None:
        if actor.role == UserRole.ADMIN:
            return
        if self._is_assigned_manager(actor, project):
            return
        raise AuthorizationError("You do not have permission to manage this project.")

    def _ensure_view_access(self, actor: User, project: Project) -> None:
        if actor.role == UserRole.ADMIN:
            return
        if self._is_assigned_manager(actor, project):
            return
        if actor.role == UserRole.EMPLOYEE:
            membership = self.member_repo.get_by_project_and_user(project.id, actor.id)
            if membership is not None:
                return
        raise AuthorizationError("You do not have permission to view this project.")

    def _validate_manager_candidate(self, user_id: UUID, label: str) -> User:
        candidate = self.user_repo.get_by_id(user_id)
        if candidate is None or not candidate.is_active:
            raise BusinessValidationError(f"{label} must be an active user.")
        if candidate.role != UserRole.MANAGER:
            raise BusinessValidationError(
                f"{label} must be an active user with the Manager role."
            )
        return candidate

    def calculate_progress(self, project_id: UUID) -> float:
        """Compute dynamic project progress from active tasks: (done / total) * 100."""
        completed, total = self.task_repo.get_task_counts_for_project(project_id)
        if total == 0:
            return 0.0
        return round((completed / total) * 100.0, 2)

    def create_project(
        self,
        actor: User,
        payload: ProjectCreate,
        *,
        ip_address: str | None = None,
    ) -> Project:
        """Create an approved project (Admin) or a pending proposal (Manager)."""
        if actor.role not in (UserRole.ADMIN, UserRole.MANAGER):
            raise AuthorizationError("Employees cannot create projects.")

        if actor.role == UserRole.MANAGER:
            if payload.manager_id is not None and payload.manager_id != actor.id:
                raise AuthorizationError(
                    "Managers can only propose projects with themselves as Primary Manager."
                )
            if payload.backup_manager_id is None:
                raise BusinessValidationError(
                    "Backup Manager is required for project proposals."
                )
            if payload.status == ProjectStatus.ACTIVE:
                raise BusinessValidationError(
                    "Pending project proposals cannot be created with active status."
                )

            manager_id = actor.id
            backup_manager_id = payload.backup_manager_id
            if backup_manager_id == manager_id:
                raise BusinessValidationError(
                    "Primary and Backup Managers must not be the same user."
                )
            self._validate_manager_candidate(backup_manager_id, "Backup Manager")

            approval_status = ProjectApprovalStatus.PENDING
            approved_by = None
            approved_at = None
        else:
            if payload.manager_id is None:
                raise BusinessValidationError("Primary Manager is required.")
            if payload.backup_manager_id is None:
                raise BusinessValidationError("Backup Manager is required.")

            manager_id = payload.manager_id
            backup_manager_id = payload.backup_manager_id
            if backup_manager_id == manager_id:
                raise BusinessValidationError(
                    "Primary and Backup Managers must not be the same user."
                )
            self._validate_manager_candidate(manager_id, "Primary Manager")
            self._validate_manager_candidate(backup_manager_id, "Backup Manager")

            approval_status = ProjectApprovalStatus.APPROVED
            approved_by = actor.id
            approved_at = datetime.now(timezone.utc)

        project = self.project_repo.create(
            name=payload.name,
            description=payload.description,
            status=payload.status,
            priority=payload.priority,
            start_date=payload.start_date,
            end_date=payload.end_date,
            manager_id=manager_id,
            backup_manager_id=backup_manager_id,
            approval_status=approval_status,
            approved_by=approved_by,
            approved_at=approved_at,
            created_by=actor.id,
        )
        self.activity_service.log_event(
            actor_id=actor.id,
            action="PROJECT_CREATED",
            entity_type="project",
            entity_id=project.id,
            details={
                "name": project.name,
                "manager_id": str(project.manager_id),
                "backup_manager_id": str(project.backup_manager_id)
                if project.backup_manager_id
                else None,
                "approval_status": project.approval_status.value,
            },
            ip_address=ip_address,
        )
        return project

    def approve_project(
        self,
        actor: User,
        project_id: UUID,
        *,
        ip_address: str | None = None,
    ) -> Project:
        """Approve a project proposal (Admin only)."""
        if actor.role != UserRole.ADMIN:
            raise AuthorizationError("Only administrators can approve projects.")

        project = self._get_active_project_or_404(project_id)
        if project.approval_status == ProjectApprovalStatus.APPROVED:
            raise BusinessValidationError("Project is already approved.")

        updated = self.project_repo.set_approval_status(
            project,
            approval_status=ProjectApprovalStatus.APPROVED,
            approved_by=actor.id,
            approved_at=datetime.now(timezone.utc),
            rejection_reason=None,
        )
        self.activity_service.log_event(
            actor_id=actor.id,
            action="PROJECT_APPROVED",
            entity_type="project",
            entity_id=updated.id,
            details={"name": updated.name, "approval_status": "approved"},
            ip_address=ip_address,
        )
        return updated

    def reject_project(
        self,
        actor: User,
        project_id: UUID,
        rejection_reason: str,
        *,
        ip_address: str | None = None,
    ) -> Project:
        """Reject a project proposal with a reason (Admin only)."""
        if actor.role != UserRole.ADMIN:
            raise AuthorizationError("Only administrators can reject projects.")

        project = self._get_active_project_or_404(project_id)
        if project.status == ProjectStatus.ACTIVE:
            self.project_repo.update(project, status=ProjectStatus.PLANNING)

        updated = self.project_repo.set_approval_status(
            project,
            approval_status=ProjectApprovalStatus.REJECTED,
            approved_by=actor.id,
            approved_at=datetime.now(timezone.utc),
            rejection_reason=rejection_reason,
        )
        self.activity_service.log_event(
            actor_id=actor.id,
            action="PROJECT_REJECTED",
            entity_type="project",
            entity_id=updated.id,
            details={
                "name": updated.name,
                "approval_status": "rejected",
                "rejection_reason": rejection_reason,
            },
            ip_address=ip_address,
        )
        return updated

    def get_approval_history(self, actor: User, project_id: UUID) -> list[ActivityLog]:
        """Return project approval audit history (Admin only)."""
        if actor.role != UserRole.ADMIN:
            raise AuthorizationError("Only administrators can view approval history.")

        project = self._get_active_project_or_404(project_id)
        logs, _ = self.log_repo.get_by_entity("project", project.id, limit=200)
        return [entry for entry in logs if entry.action in _APPROVAL_ACTIONS]

    def get_project(self, actor: User, project_id: UUID) -> tuple[Project, float]:
        """Retrieve project details and dynamic progress for authorized users."""
        project = self._get_active_project_or_404(project_id)
        self._ensure_view_access(actor, project)
        return project, self.calculate_progress(project.id)

    def list_projects(
        self,
        actor: User,
        *,
        status: ProjectStatus | None = None,
        approval_status: ProjectApprovalStatus | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[tuple[Project, float]], int]:
        """List projects scoped by user role along with computed progress."""
        if actor.role == UserRole.ADMIN:
            projects, total = self.project_repo.get_all(
                status=status,
                approval_status=approval_status,
                limit=limit,
                offset=offset,
            )
        elif actor.role == UserRole.MANAGER:
            projects, total = self.project_repo.get_all(
                status=status,
                approval_status=approval_status,
                manager_id=actor.id,
                limit=limit,
                offset=offset,
            )
        else:
            projects, total = self.project_repo.get_projects_for_member(
                actor.id,
                status=status,
                limit=limit,
                offset=offset,
            )

        results = [(proj, self.calculate_progress(proj.id)) for proj in projects]
        return results, total

    def update_project(
        self,
        actor: User,
        project_id: UUID,
        payload: ProjectUpdate,
        *,
        ip_address: str | None = None,
    ) -> Project:
        """Update project metadata with governance, ownership, and date validation."""
        project = self._get_active_project_or_404(project_id)
        self._ensure_manage_access(actor, project)

        updates = payload.model_dump(exclude_unset=True)
        if actor.role != UserRole.ADMIN and (
            "manager_id" in updates or "backup_manager_id" in updates
        ):
            raise AuthorizationError(
                "Only administrators can modify project manager assignments."
            )

        if (
            updates.get("status") == ProjectStatus.ACTIVE
            and project.approval_status != ProjectApprovalStatus.APPROVED
        ):
            raise BusinessValidationError(
                "Pending or rejected projects cannot become active."
            )

        if (
            actor.role == UserRole.MANAGER
            and project.approval_status != ProjectApprovalStatus.APPROVED
            and updates.get("status") in (ProjectStatus.COMPLETED, ProjectStatus.ON_HOLD)
        ):
            raise BusinessValidationError(
                "Project must be approved before changing operational lifecycle status."
            )

        new_manager = updates.get("manager_id", project.manager_id)
        new_backup = updates.get("backup_manager_id", project.backup_manager_id)
        if "manager_id" in updates:
            if updates["manager_id"] is None:
                raise BusinessValidationError("Primary Manager is required.")
            self._validate_manager_candidate(updates["manager_id"], "Primary Manager")
        if "backup_manager_id" in updates:
            if updates["backup_manager_id"] is None:
                raise BusinessValidationError("Backup Manager is required.")
            self._validate_manager_candidate(
                updates["backup_manager_id"], "Backup Manager"
            )
        if new_backup is not None and new_backup == new_manager:
            raise BusinessValidationError(
                "Primary and Backup Managers must not be the same user."
            )

        new_start = updates.get("start_date", project.start_date)
        new_end = updates.get("end_date", project.end_date)
        if new_start is not None and new_end is not None and new_end < new_start:
            raise BusinessValidationError("end_date cannot be earlier than start_date.")

        if (
            project.status == ProjectStatus.ARCHIVED
            and "status" in updates
            and updates["status"] != ProjectStatus.ARCHIVED
            and actor.role != UserRole.ADMIN
        ):
            raise BusinessValidationError("Only administrators can unarchive a project.")

        updated = self.project_repo.update(project, **updates)
        self.activity_service.log_event(
            actor_id=actor.id,
            action="PROJECT_UPDATED",
            entity_type="project",
            entity_id=updated.id,
            details={"updated_fields": sorted(updates.keys())},
            ip_address=ip_address,
        )
        return updated

    def soft_delete_project(
        self,
        actor: User,
        project_id: UUID,
        *,
        ip_address: str | None = None,
    ) -> Project:
        """Soft-delete a project (Admin or owning Primary/Backup Manager)."""
        project = self._get_active_project_or_404(project_id)
        self._ensure_manage_access(actor, project)

        deleted = self.project_repo.soft_delete(project)
        self.activity_service.log_event(
            actor_id=actor.id,
            action="PROJECT_DELETED",
            entity_type="project",
            entity_id=deleted.id,
            details={"name": deleted.name},
            ip_address=ip_address,
        )
        return deleted

    def add_member(
        self,
        actor: User,
        project_id: UUID,
        user_id: UUID,
        *,
        ip_address: str | None = None,
    ) -> ProjectMember:
        """Add an active employee to an approved project."""
        project = self._get_active_project_or_404(project_id)
        self._ensure_manage_access(actor, project)
        if (
            actor.role == UserRole.MANAGER
            and project.approval_status != ProjectApprovalStatus.APPROVED
        ):
            raise BusinessValidationError(
                "Project must be approved before managing team members."
            )

        target_user = self.user_repo.get_by_id(user_id)
        if target_user is None:
            raise NotFoundError("Employee not found.")
        if not target_user.is_active:
            raise BusinessValidationError("Inactive employees cannot be added to a project.")

        try:
            member = self.member_repo.add_member(project.id, target_user.id)
        except ValueError as exc:
            raise ConflictError(str(exc)) from exc

        self.activity_service.log_event(
            actor_id=actor.id,
            action="PROJECT_MEMBER_ADDED",
            entity_type="project",
            entity_id=project.id,
            details={"user_id": str(target_user.id)},
            ip_address=ip_address,
        )
        return member

    def remove_member(
        self,
        actor: User,
        project_id: UUID,
        user_id: UUID,
        *,
        ip_address: str | None = None,
    ) -> None:
        """Remove an employee from an approved project."""
        project = self._get_active_project_or_404(project_id)
        self._ensure_manage_access(actor, project)
        if (
            actor.role == UserRole.MANAGER
            and project.approval_status != ProjectApprovalStatus.APPROVED
        ):
            raise BusinessValidationError(
                "Project must be approved before managing team members."
            )

        member = self.member_repo.get_by_project_and_user(project.id, user_id)
        if member is None:
            raise NotFoundError("Project membership not found.")

        self.member_repo.remove_member(member)
        self.activity_service.log_event(
            actor_id=actor.id,
            action="PROJECT_MEMBER_REMOVED",
            entity_type="project",
            entity_id=project.id,
            details={"user_id": str(user_id)},
            ip_address=ip_address,
        )

    def list_members(
        self,
        actor: User,
        project_id: UUID,
        *,
        limit: int = 100,
        offset: int = 0,
    ) -> list[ProjectMember]:
        """List project members for users authorized to view the project."""
        project = self._get_active_project_or_404(project_id)
        self._ensure_view_access(actor, project)
        members, _ = self.member_repo.get_project_members(
            project.id,
            limit=limit,
            offset=offset,
        )
        return members
