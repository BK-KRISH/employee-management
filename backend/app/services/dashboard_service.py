"""Role-aware dashboard summary service."""

from datetime import date

from sqlalchemy.orm import Session

from app.models.project import ProjectStatus
from app.models.task import TaskStatus
from app.models.user import User, UserRole
from app.repositories.project_repository import ProjectRepository
from app.repositories.task_repository import TaskRepository
from app.repositories.user_repository import UserRepository
from app.schemas.dashboard import (
    AdminDashboardSummary,
    EmployeeDashboardSummary,
    ManagerDashboardSummary,
)


class DashboardService:
    """Aggregates role-scoped KPIs using existing repositories."""

    def __init__(self, db: Session) -> None:
        self.db = db
        self.user_repo = UserRepository(db)
        self.project_repo = ProjectRepository(db)
        self.task_repo = TaskRepository(db)

    def get_summary(
        self,
        actor: User,
    ) -> AdminDashboardSummary | ManagerDashboardSummary | EmployeeDashboardSummary:
        """Return dashboard metrics tailored to Admin, Manager, or Employee."""
        if actor.role == UserRole.ADMIN:
            return self._admin_summary()
        if actor.role == UserRole.MANAGER:
            return self._manager_summary(actor)
        return self._employee_summary(actor)

    def _admin_summary(self) -> AdminDashboardSummary:
        _, total_active_employees = self.user_repo.get_all(is_active=True, limit=1, offset=0)
        total_projects = self.project_repo.count_projects()
        active_projects = self.project_repo.count_projects(status=ProjectStatus.ACTIVE)
        completed_projects = self.project_repo.count_projects(status=ProjectStatus.COMPLETED)
        total_active_tasks = self.task_repo.count_tasks()
        completed_tasks = self.task_repo.count_tasks(status=TaskStatus.DONE)

        return AdminDashboardSummary(
            total_active_employees=total_active_employees,
            total_projects=total_projects,
            active_projects=active_projects,
            completed_projects=completed_projects,
            total_active_tasks=total_active_tasks,
            completed_tasks=completed_tasks,
        )

    def _manager_summary(self, manager: User) -> ManagerDashboardSummary:
        owned_projects_list, owned_projects = self.project_repo.get_all(
            manager_id=manager.id,
            limit=1000,
            offset=0,
        )
        active_projects = self.project_repo.count_projects(
            status=ProjectStatus.ACTIVE,
            manager_id=manager.id,
        )
        completed_projects = self.project_repo.count_projects(
            status=ProjectStatus.COMPLETED,
            manager_id=manager.id,
        )
        owned_ids = [proj.id for proj in owned_projects_list]
        total_tasks = self.task_repo.count_tasks(project_ids=owned_ids)
        completed_tasks = self.task_repo.count_tasks(
            project_ids=owned_ids,
            status=TaskStatus.DONE,
        )
        pending_tasks = self.task_repo.count_tasks(
            project_ids=owned_ids,
            exclude_status=TaskStatus.DONE,
        )

        return ManagerDashboardSummary(
            owned_projects=owned_projects,
            active_projects=active_projects,
            completed_projects=completed_projects,
            total_tasks_in_owned_projects=total_tasks,
            pending_tasks=pending_tasks,
            completed_tasks=completed_tasks,
        )

    def _employee_summary(self, employee: User) -> EmployeeDashboardSummary:
        assigned_tasks = self.task_repo.count_tasks(assignee_id=employee.id)
        tasks_by_status = {
            status_val.value: self.task_repo.count_tasks(
                assignee_id=employee.id,
                status=status_val,
            )
            for status_val in TaskStatus
        }
        overdue_tasks = self.task_repo.count_tasks(
            assignee_id=employee.id,
            exclude_status=TaskStatus.DONE,
            overdue_before=date.today(),
        )
        completed_tasks = tasks_by_status[TaskStatus.DONE.value]
        _, member_projects = self.project_repo.get_projects_for_member(
            employee.id,
            limit=1,
            offset=0,
        )

        return EmployeeDashboardSummary(
            assigned_tasks=assigned_tasks,
            tasks_by_status=tasks_by_status,
            overdue_tasks=overdue_tasks,
            completed_tasks=completed_tasks,
            member_projects=member_projects,
        )
