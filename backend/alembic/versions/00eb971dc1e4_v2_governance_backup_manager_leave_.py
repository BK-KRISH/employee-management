"""v2_governance_backup_manager_leave_requests

Revision ID: 00eb971dc1e4
Revises: 57ce2034505e
Create Date: 2026-12-15 17:29:44.724118

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = "00eb971dc1e4"
down_revision: Union[str, Sequence[str], None] = "57ce2034505e"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


project_priority_enum = postgresql.ENUM(
    "low", "medium", "high", "critical", name="project_priority", create_type=False
)
project_approval_status_enum = postgresql.ENUM(
    "pending", "approved", "rejected", name="project_approval_status", create_type=False
)
leave_status_enum = postgresql.ENUM(
    "pending", "approved", "rejected", "cancelled", name="leave_status", create_type=False
)


def upgrade() -> None:
    """Upgrade schema with v2.0 governance, backup manager, and leave tables."""
    bind = op.get_bind()
    postgresql.ENUM(
        "low", "medium", "high", "critical", name="project_priority"
    ).create(bind, checkfirst=True)
    postgresql.ENUM(
        "pending", "approved", "rejected", name="project_approval_status"
    ).create(bind, checkfirst=True)
    postgresql.ENUM(
        "pending", "approved", "rejected", "cancelled", name="leave_status"
    ).create(bind, checkfirst=True)

    op.create_table(
        "leave_requests",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("employee_id", sa.UUID(), nullable=False),
        sa.Column("reviewer_id", sa.UUID(), nullable=True),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("end_date", sa.Date(), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column(
            "status",
            leave_status_enum,
            server_default="pending",
            nullable=False,
        ),
        sa.Column("review_comment", sa.Text(), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["employee_id"], ["users.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["reviewer_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_leave_requests_employee_id"),
        "leave_requests",
        ["employee_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_leave_requests_reviewer_id"),
        "leave_requests",
        ["reviewer_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_leave_requests_status"),
        "leave_requests",
        ["status"],
        unique=False,
    )

    op.add_column(
        "projects",
        sa.Column(
            "priority",
            project_priority_enum,
            server_default="medium",
            nullable=False,
        ),
    )
    op.add_column(
        "projects", sa.Column("backup_manager_id", sa.UUID(), nullable=True)
    )
    op.add_column(
        "projects",
        sa.Column(
            "approval_status",
            project_approval_status_enum,
            server_default="approved",
            nullable=False,
        ),
    )
    op.alter_column(
        "projects",
        "approval_status",
        existing_type=project_approval_status_enum,
        server_default="pending",
        existing_nullable=False,
    )
    op.add_column("projects", sa.Column("approved_by", sa.UUID(), nullable=True))
    op.add_column(
        "projects",
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column("projects", sa.Column("rejection_reason", sa.Text(), nullable=True))
    op.create_index(
        op.f("ix_projects_approval_status"),
        "projects",
        ["approval_status"],
        unique=False,
    )
    op.create_index(
        op.f("ix_projects_backup_manager_id"),
        "projects",
        ["backup_manager_id"],
        unique=False,
    )
    op.create_foreign_key(
        "fk_projects_backup_manager_id",
        "projects",
        "users",
        ["backup_manager_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_foreign_key(
        "fk_projects_approved_by",
        "projects",
        "users",
        ["approved_by"],
        ["id"],
        ondelete="SET NULL",
    )

    op.add_column("tasks", sa.Column("start_date", sa.Date(), nullable=True))

    op.add_column(
        "users", sa.Column("reporting_manager_id", sa.UUID(), nullable=True)
    )
    op.create_index(
        op.f("ix_users_reporting_manager_id"),
        "users",
        ["reporting_manager_id"],
        unique=False,
    )
    op.create_foreign_key(
        "fk_users_reporting_manager_id",
        "users",
        "users",
        ["reporting_manager_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    """Downgrade schema cleanly without touching existing v1 tables."""
    op.drop_constraint("fk_users_reporting_manager_id", "users", type_="foreignkey")
    op.drop_index(op.f("ix_users_reporting_manager_id"), table_name="users")
    op.drop_column("users", "reporting_manager_id")

    op.drop_column("tasks", "start_date")

    op.drop_constraint("fk_projects_approved_by", "projects", type_="foreignkey")
    op.drop_constraint("fk_projects_backup_manager_id", "projects", type_="foreignkey")
    op.drop_index(op.f("ix_projects_backup_manager_id"), table_name="projects")
    op.drop_index(op.f("ix_projects_approval_status"), table_name="projects")
    op.drop_column("projects", "rejection_reason")
    op.drop_column("projects", "approved_at")
    op.drop_column("projects", "approved_by")
    op.drop_column("projects", "approval_status")
    op.drop_column("projects", "backup_manager_id")
    op.drop_column("projects", "priority")

    op.drop_index(op.f("ix_leave_requests_status"), table_name="leave_requests")
    op.drop_index(op.f("ix_leave_requests_reviewer_id"), table_name="leave_requests")
    op.drop_index(op.f("ix_leave_requests_employee_id"), table_name="leave_requests")
    op.drop_table("leave_requests")

    bind = op.get_bind()
    postgresql.ENUM(name="leave_status").drop(bind, checkfirst=True)
    postgresql.ENUM(name="project_approval_status").drop(bind, checkfirst=True)
    postgresql.ENUM(name="project_priority").drop(bind, checkfirst=True)
