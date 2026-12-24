"""Repository for LeaveRequest data access operations."""

from datetime import date, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.leave_request import LeaveRequest, LeaveStatus
from app.models.user import User, UserRole


class LeaveRequestRepository:
    """Encapsulates synchronous SQLAlchemy 2.x queries for LeaveRequest entities."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def get_by_id(self, leave_id: UUID) -> LeaveRequest | None:
        """Fetch a leave request by primary key."""
        stmt = select(LeaveRequest).where(LeaveRequest.id == leave_id)
        return self.db.scalar(stmt)

    def _list_with_filters(
        self,
        filters: list[Any],
        *,
        join_employee: bool = False,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[LeaveRequest], int]:
        """Execute paginated leave request query with shared count logic."""
        count_stmt = select(func.count()).select_from(LeaveRequest)
        stmt = select(LeaveRequest)

        if join_employee:
            count_stmt = count_stmt.join(User, User.id == LeaveRequest.employee_id)
            stmt = stmt.join(User, User.id == LeaveRequest.employee_id)

        if filters:
            count_stmt = count_stmt.where(*filters)
            stmt = stmt.where(*filters)

        total = self.db.scalar(count_stmt) or 0
        stmt = stmt.order_by(LeaveRequest.created_at.desc()).limit(limit).offset(offset)
        items = list(self.db.scalars(stmt).all())
        return items, total

    def get_by_employee(
        self,
        employee_id: UUID,
        *,
        status: LeaveStatus | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[LeaveRequest], int]:
        """Return paginated leave requests submitted by a specific employee."""
        filters: list[Any] = [LeaveRequest.employee_id == employee_id]
        if status is not None:
            filters.append(LeaveRequest.status == status)
        return self._list_with_filters(filters, limit=limit, offset=offset)

    def get_by_reporting_manager(
        self,
        manager_id: UUID,
        *,
        status: LeaveStatus | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[LeaveRequest], int]:
        """Return paginated leave requests for employees reporting to manager_id."""
        filters: list[Any] = [
            User.reporting_manager_id == manager_id,
            User.role == UserRole.EMPLOYEE,
            LeaveRequest.employee_id != manager_id,
        ]
        if status is not None:
            filters.append(LeaveRequest.status == status)
        return self._list_with_filters(
            filters,
            join_employee=True,
            limit=limit,
            offset=offset,
        )

    def get_all(
        self,
        *,
        status: LeaveStatus | None = None,
        employee_id: UUID | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[LeaveRequest], int]:
        """Return paginated company-wide leave requests with optional filters."""
        filters: list[Any] = []
        if status is not None:
            filters.append(LeaveRequest.status == status)
        if employee_id is not None:
            filters.append(LeaveRequest.employee_id == employee_id)
        return self._list_with_filters(filters, limit=limit, offset=offset)

    def create(
        self,
        *,
        employee_id: UUID,
        start_date: date,
        end_date: date,
        reason: str,
        commit: bool = True,
    ) -> LeaveRequest:
        """Persist a new pending LeaveRequest record."""
        leave_request = LeaveRequest(
            employee_id=employee_id,
            start_date=start_date,
            end_date=end_date,
            reason=reason,
            status=LeaveStatus.PENDING,
        )
        self.db.add(leave_request)
        if commit:
            self.db.commit()
            self.db.refresh(leave_request)
        else:
            self.db.flush()
        return leave_request

    def update_status(
        self,
        leave_request: LeaveRequest,
        *,
        status: LeaveStatus,
        reviewer_id: UUID | None = None,
        review_comment: str | None = None,
        reviewed_at: datetime | None = None,
        update_review_fields: bool = True,
        commit: bool = True,
    ) -> LeaveRequest:
        """Update leave status and optional review metadata."""
        leave_request.status = status
        if update_review_fields:
            leave_request.reviewer_id = reviewer_id
            leave_request.review_comment = review_comment
            leave_request.reviewed_at = reviewed_at
        if commit:
            self.db.commit()
            self.db.refresh(leave_request)
        else:
            self.db.flush()
        return leave_request
