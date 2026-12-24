"""Service layer for employee leave requests, approvals, overrides, and task coverage."""

from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy.orm import Session

from app.core.exceptions import (
    AuthorizationError,
    BusinessValidationError,
    NotFoundError,
)
from app.models.activity_log import ActivityLog
from app.models.leave_request import LeaveRequest, LeaveStatus
from app.models.task import Task
from app.models.user import User, UserRole
from app.repositories.activity_log_repository import ActivityLogRepository
from app.repositories.leave_request_repository import LeaveRequestRepository
from app.repositories.task_repository import TaskRepository
from app.schemas.leave_request import LeaveOverrideRequest, LeaveRequestCreate
from app.services.activity_log_service import ActivityLogService


class LeaveRequestService:
    """Enforces leave workflow, reporting-manager RBAC, Admin overrides, and task coverage."""

    def __init__(self, db: Session) -> None:
        self.db = db
        self.leave_repo = LeaveRequestRepository(db)
        self.task_repo = TaskRepository(db)
        self.log_repo = ActivityLogRepository(db)
        self.activity_service = ActivityLogService(db)

    def _get_leave_or_404(self, leave_id: UUID) -> LeaveRequest:
        leave = self.leave_repo.get_by_id(leave_id)
        if leave is None:
            raise NotFoundError("Leave request not found.")
        return leave

    def _is_reporting_manager(self, manager: User, leave: LeaveRequest) -> bool:
        return (
            manager.role == UserRole.MANAGER
            and leave.employee_id != manager.id
            and leave.employee is not None
            and leave.employee.role == UserRole.EMPLOYEE
            and leave.employee.reporting_manager_id == manager.id
        )

    def submit_leave_request(
        self,
        actor: User,
        payload: LeaveRequestCreate,
        *,
        ip_address: str | None = None,
    ) -> LeaveRequest:
        """Submit a new pending leave request for the authenticated user."""
        if payload.end_date < payload.start_date:
            raise BusinessValidationError("end_date cannot be earlier than start_date.")
        reason = payload.reason.strip()
        if not reason:
            raise BusinessValidationError("Leave reason cannot be empty.")

        leave = self.leave_repo.create(
            employee_id=actor.id,
            start_date=payload.start_date,
            end_date=payload.end_date,
            reason=reason,
            commit=False,
        )
        self.activity_service.log_event(
            actor_id=actor.id,
            action="LEAVE_SUBMITTED",
            entity_type="leave_request",
            entity_id=leave.id,
            details={
                "employee_id": str(actor.id),
                "start_date": leave.start_date.isoformat(),
                "end_date": leave.end_date.isoformat(),
                "status": leave.status.value,
            },
            ip_address=ip_address,
            commit=False,
        )
        self.db.commit()
        self.db.refresh(leave)
        return leave

    def list_my_leave_requests(
        self,
        actor: User,
        *,
        status: LeaveStatus | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[LeaveRequest], int]:
        """List leave requests submitted by the authenticated user."""
        return self.leave_repo.get_by_employee(
            actor.id,
            status=status,
            limit=limit,
            offset=offset,
        )

    def list_team_leave_requests(
        self,
        actor: User,
        *,
        status: LeaveStatus | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[LeaveRequest], int]:
        """List leave requests for employees reporting directly to the Manager/Admin."""
        if actor.role not in {UserRole.MANAGER, UserRole.ADMIN}:
            raise AuthorizationError("Only Managers or Admins can view team leave requests.")
        return self.leave_repo.get_by_reporting_manager(
            actor.id,
            status=status,
            limit=limit,
            offset=offset,
        )

    def list_all_leave_requests(
        self,
        actor: User,
        *,
        status: LeaveStatus | None = None,
        employee_id: UUID | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[LeaveRequest], int]:
        """List all company leave requests (Admin only)."""
        if actor.role != UserRole.ADMIN:
            raise AuthorizationError("Only Admin can view all company leave requests.")
        return self.leave_repo.get_all(
            status=status,
            employee_id=employee_id,
            limit=limit,
            offset=offset,
        )

    def get_leave_request(self, actor: User, leave_id: UUID) -> LeaveRequest:
        """Retrieve a single leave request if the actor is authorized to view it."""
        leave = self._get_leave_or_404(leave_id)
        if actor.role == UserRole.ADMIN:
            return leave
        if leave.employee_id == actor.id:
            return leave
        if self._is_reporting_manager(actor, leave):
            return leave
        raise AuthorizationError("You do not have permission to view this leave request.")

    def cancel_leave_request(
        self,
        actor: User,
        leave_id: UUID,
        *,
        ip_address: str | None = None,
    ) -> LeaveRequest:
        """Allow an employee to cancel their own non-rejected, non-cancelled leave request."""
        leave = self._get_leave_or_404(leave_id)
        if leave.employee_id != actor.id:
            raise AuthorizationError("You can only cancel your own leave requests.")
        if leave.status in {LeaveStatus.REJECTED, LeaveStatus.CANCELLED}:
            raise BusinessValidationError(
                f"Cannot cancel a leave request with status '{leave.status.value}'."
            )

        previous_status = leave.status.value
        self.leave_repo.update_status(
            leave,
            status=LeaveStatus.CANCELLED,
            update_review_fields=False,
            commit=False,
        )
        self.activity_service.log_event(
            actor_id=actor.id,
            action="LEAVE_CANCELLED",
            entity_type="leave_request",
            entity_id=leave.id,
            details={
                "employee_id": str(leave.employee_id),
                "previous_status": previous_status,
                "new_status": LeaveStatus.CANCELLED.value,
            },
            ip_address=ip_address,
            commit=False,
        )
        self.db.commit()
        self.db.refresh(leave)
        return leave

    def review_leave_request(
        self,
        actor: User,
        leave_id: UUID,
        *,
        decision: LeaveStatus,
        review_comment: str | None = None,
        ip_address: str | None = None,
    ) -> LeaveRequest:
        """Approve or reject a pending leave request without mutating assigned tasks."""
        if decision not in {LeaveStatus.APPROVED, LeaveStatus.REJECTED}:
            raise BusinessValidationError("Review decision must be 'approved' or 'rejected'.")
        if actor.role == UserRole.EMPLOYEE:
            raise AuthorizationError("Employees cannot review leave requests.")

        leave = self._get_leave_or_404(leave_id)
        if actor.role == UserRole.MANAGER:
            if leave.employee_id == actor.id:
                raise AuthorizationError("Managers cannot review their own leave requests.")
            if not self._is_reporting_manager(actor, leave):
                raise AuthorizationError(
                    "You can only review leave requests for your reporting team."
                )

        if leave.status != LeaveStatus.PENDING:
            raise BusinessValidationError("Only pending leave requests can be reviewed.")

        previous_status = leave.status.value
        clean_comment = review_comment.strip() if review_comment else None
        self.leave_repo.update_status(
            leave,
            status=decision,
            reviewer_id=actor.id,
            review_comment=clean_comment,
            reviewed_at=datetime.now(UTC),
            update_review_fields=True,
            commit=False,
        )
        action = "LEAVE_APPROVED" if decision == LeaveStatus.APPROVED else "LEAVE_REJECTED"
        self.activity_service.log_event(
            actor_id=actor.id,
            action=action,
            entity_type="leave_request",
            entity_id=leave.id,
            details={
                "employee_id": str(leave.employee_id),
                "reviewer_id": str(actor.id),
                "previous_status": previous_status,
                "new_status": decision.value,
                "review_comment": clean_comment,
            },
            ip_address=ip_address,
            commit=False,
        )
        self.db.commit()
        self.db.refresh(leave)
        return leave

    def override_leave_request(
        self,
        actor: User,
        leave_id: UUID,
        payload: LeaveOverrideRequest,
        *,
        ip_address: str | None = None,
    ) -> LeaveRequest:
        """Allow Admin to override a previous decision while preserving prior review history."""
        if actor.role != UserRole.ADMIN:
            raise AuthorizationError("Only Admin can override leave decisions.")

        leave = self._get_leave_or_404(leave_id)
        if leave.status == LeaveStatus.CANCELLED:
            raise BusinessValidationError("Cancelled leave requests cannot be overridden.")
        if leave.status == LeaveStatus.PENDING:
            raise BusinessValidationError(
                "Pending leave requests must be approved or rejected directly."
            )
        if payload.status == leave.status:
            raise BusinessValidationError("Override status must differ from the current status.")

        previous_status = leave.status.value
        previous_reviewer_id = str(leave.reviewer_id) if leave.reviewer_id else None
        previous_review_comment = leave.review_comment
        previous_reviewed_at = leave.reviewed_at.isoformat() if leave.reviewed_at else None

        clean_comment = payload.review_comment.strip()
        self.leave_repo.update_status(
            leave,
            status=payload.status,
            reviewer_id=actor.id,
            review_comment=clean_comment,
            reviewed_at=datetime.now(UTC),
            update_review_fields=True,
            commit=False,
        )
        self.activity_service.log_event(
            actor_id=actor.id,
            action="LEAVE_OVERRIDDEN",
            entity_type="leave_request",
            entity_id=leave.id,
            details={
                "employee_id": str(leave.employee_id),
                "actor_id": str(actor.id),
                "previous_status": previous_status,
                "new_status": payload.status.value,
                "previous_reviewer_id": previous_reviewer_id,
                "previous_review_comment": previous_review_comment,
                "previous_reviewed_at": previous_reviewed_at,
                "review_comment": clean_comment,
            },
            ip_address=ip_address,
            commit=False,
        )
        self.db.commit()
        self.db.refresh(leave)
        return leave

    def get_leave_history(self, actor: User, leave_id: UUID) -> list[ActivityLog]:
        """Return append-only activity history for a leave request."""
        self.get_leave_request(actor, leave_id)
        logs, _ = self.log_repo.get_by_entity("leave_request", leave_id, limit=100, offset=0)
        return logs

    def get_coverage_tasks(self, actor: User, leave_id: UUID) -> list[Task]:
        """Identify active tasks assigned to the employee overlapping the leave period."""
        if actor.role == UserRole.EMPLOYEE:
            raise AuthorizationError("Only authorized reviewers can view leave coverage tasks.")

        leave = self._get_leave_or_404(leave_id)
        if actor.role == UserRole.MANAGER and not self._is_reporting_manager(actor, leave):
            raise AuthorizationError(
                "You can only view leave coverage tasks for your reporting team."
            )

        return self.task_repo.get_overlapping_tasks_for_employee(
            leave.employee_id,
            leave.start_date,
            leave.end_date,
        )
