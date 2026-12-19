"""FastAPI application entrypoint for the Employee and Project Management Portal."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.router import router as api_v1_router
from app.core.config import get_settings
from app.core.error_handlers import register_exception_handlers


def create_application() -> FastAPI:
    """Create and configure the FastAPI application instance."""
    settings = get_settings()

    application = FastAPI(
        title=settings.app_name,
        version=settings.api_version,
        description=(
            "Backend REST API for the Cloud-Based Employee and Project Management "
            "Portal. Provides workforce, project, task, and audit capabilities "
            "in a three-tier architecture."
        ),
        docs_url="/docs",
        redoc_url="/redoc",
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=[settings.frontend_cors_origin],
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "Accept", "Origin"],
    )

    application.include_router(api_v1_router)
    register_exception_handlers(application)

    @application.get("/", tags=["Root"], summary="Root Endpoint")
    def read_root() -> dict[str, str]:
        """Return basic service metadata."""
        return {
            "status": "ok",
            "service": settings.app_name,
            "version": settings.api_version,
            "environment": settings.environment,
            "docs": "/docs",
        }

    @application.get("/health", tags=["Health"], summary="Application Health Check")
    def health_check() -> dict[str, str]:
        """Return overall backend service health status."""
        return {
            "status": "ok",
            "service": settings.app_name,
            "version": settings.api_version,
            "environment": settings.environment,
        }

    return application


app = create_application()
