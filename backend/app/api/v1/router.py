"""Version 1 API router integrating all endpoint modules."""

from fastapi import APIRouter, status
from fastapi.responses import JSONResponse

from app.api.v1.endpoints import auth, dashboard, employees, leaves, logs, projects, tasks
from app.core.config import get_settings
from app.db.session import check_database_connectivity

router = APIRouter(prefix="/api/v1")


@router.get("/health", tags=["Health"], summary="API v1 Health Check")
def v1_health_check() -> dict[str, str]:
    """Return operational status for the v1 API router."""
    settings = get_settings()
    return {
        "status": "ok",
        "api_version": "v1",
        "version": settings.api_version,
        "environment": settings.environment,
    }


@router.get(
    "/health/database",
    tags=["Health"],
    summary="Database Connectivity Health Check",
)
def database_health_check() -> JSONResponse:
    """Verify PostgreSQL reachability without exposing sensitive details."""
    if check_database_connectivity():
        return JSONResponse(
            status_code=status.HTTP_200_OK,
            content={"status": "ok", "database": "connected"},
        )

    return JSONResponse(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        content={"status": "error", "database": "unavailable"},
    )


router.include_router(auth.router)
router.include_router(employees.router)
router.include_router(projects.router)
router.include_router(tasks.router)
router.include_router(leaves.router)
router.include_router(dashboard.router)
router.include_router(logs.router)
