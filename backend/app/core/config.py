"""Application configuration loaded from environment variables."""

from functools import lru_cache
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Core backend application settings."""

    app_name: str = Field(
        default="Cloud-Based Employee and Project Management Portal API",
        description="Human-readable application name.",
    )
    api_version: str = Field(
        default="0.1.0",
        description="Semantic version of the backend API.",
    )
    environment: str = Field(
        default="development",
        description="Runtime environment (e.g., development, staging, production).",
    )
    frontend_cors_origin: str = Field(
        default="http://localhost:5173",
        description="Allowed frontend origin for CORS.",
    )
    database_url: str | None = Field(
        default=None,
        description="PostgreSQL connection URL loaded from DATABASE_URL environment variable.",
    )
    jwt_secret_key: str | None = Field(
        default=None,
        description="Secret key for signing JWTs, loaded from JWT_SECRET_KEY.",
    )
    jwt_algorithm: str = Field(
        default="HS256",
        description="JWT signing algorithm.",
    )
    access_token_expire_minutes: int = Field(
        default=15,
        ge=1,
        description="Access token lifetime in minutes.",
    )
    refresh_token_expire_days: int = Field(
        default=7,
        ge=1,
        description="Refresh token lifetime in days.",
    )
    refresh_cookie_name: str = Field(
        default="refresh_token",
        description="HttpOnly cookie name for refresh token.",
    )
    refresh_cookie_httponly: bool = Field(
        default=True,
        description="Prevent JavaScript access to the refresh cookie.",
    )
    refresh_cookie_samesite: Literal["lax", "strict", "none"] = Field(
        default="lax",
        description="SameSite policy for the refresh cookie.",
    )
    refresh_cookie_secure: bool = Field(
        default=False,
        description="Set Secure flag on refresh cookie (True under HTTPS in production).",
    )
    refresh_cookie_path: str = Field(
        default="/api/v1/auth",
        description="URL path scope for the refresh cookie.",
    )
    refresh_cookie_domain: str | None = Field(
        default=None,
        description="Optional cookie domain restriction for production.",
    )
    require_origin_for_cookie_auth: bool = Field(
        default=True,
        description="Require exact allowed Origin header on cookie-authenticated endpoints.",
    )

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )


@lru_cache
def get_settings() -> Settings:
    """Return a cached Settings instance."""
    return Settings()
