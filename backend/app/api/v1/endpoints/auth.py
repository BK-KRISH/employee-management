"""Authentication API endpoints with HttpOnly refresh cookies and CSRF origin checks."""

from urllib.parse import urlparse

from fastapi import APIRouter, Depends, Request, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.dependencies import get_current_user, get_db
from app.core.exceptions import AuthenticationError, AuthorizationError
from app.models.user import User
from app.schemas.auth import (
    CurrentUserResponse,
    LoginRequest,
    TokenResponse,
)
from app.schemas.common import MessageResponse
from app.services.auth_service import AuthService

router = APIRouter(prefix="/auth", tags=["Authentication"])
_optional_bearer = HTTPBearer(auto_error=False)


def _client_ip(request: Request) -> str | None:
    return request.client.host if request.client else None


def _verify_csrf_origin(
    request: Request,
    settings: Settings,
    *,
    require_header: bool = True,
) -> None:
    """Validate Origin/Referer on auth endpoints to mitigate CSRF."""
    allowed_origin = settings.frontend_cors_origin.rstrip("/")
    origin = request.headers.get("origin")
    if origin is not None:
        if origin.rstrip("/") != allowed_origin:
            raise AuthorizationError("Cross-site request origin is not allowed.")
        return

    referer = request.headers.get("referer")
    if referer is not None:
        parsed = urlparse(referer)
        referer_origin = f"{parsed.scheme}://{parsed.netloc}".rstrip("/")
        if referer_origin != allowed_origin:
            raise AuthorizationError("Cross-site request referer is not allowed.")
        return

    if require_header and settings.require_origin_for_cookie_auth:
        raise AuthorizationError("Missing Origin header for cookie-authenticated request.")


def _set_refresh_cookie(
    response: Response,
    refresh_token: str,
    settings: Settings,
) -> None:
    """Attach the refresh token as a configured HttpOnly cookie."""
    response.set_cookie(
        key=settings.refresh_cookie_name,
        value=refresh_token,
        max_age=settings.refresh_token_expire_days * 86400,
        path=settings.refresh_cookie_path,
        domain=settings.refresh_cookie_domain,
        secure=settings.refresh_cookie_secure,
        httponly=settings.refresh_cookie_httponly,
        samesite=settings.refresh_cookie_samesite,
    )


def _clear_refresh_cookie(response: Response, settings: Settings) -> None:
    """Expire and remove the refresh-token cookie."""
    response.delete_cookie(
        key=settings.refresh_cookie_name,
        path=settings.refresh_cookie_path,
        domain=settings.refresh_cookie_domain,
        secure=settings.refresh_cookie_secure,
        httponly=settings.refresh_cookie_httponly,
        samesite=settings.refresh_cookie_samesite,
    )


@router.post("/login", response_model=TokenResponse, summary="User Login")
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> TokenResponse:
    """Authenticate with email/password, set HttpOnly refresh cookie, return access token."""
    _verify_csrf_origin(request, settings, require_header=False)
    service = AuthService(db, settings)
    issued = service.login(
        payload.email,
        payload.password,
        ip_address=_client_ip(request),
    )
    _set_refresh_cookie(response, issued.refresh_token, settings)
    return TokenResponse(
        access_token=issued.access_token,
        token_type=issued.token_type,
        expires_in=issued.expires_in,
    )


@router.post("/refresh", response_model=TokenResponse, summary="Refresh Access Token")
def refresh_token(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> TokenResponse:
    """Validate and rotate the HttpOnly refresh cookie, returning a new access token."""
    _verify_csrf_origin(request, settings)
    raw_refresh = request.cookies.get(settings.refresh_cookie_name)
    if not raw_refresh:
        _clear_refresh_cookie(response, settings)
        raise AuthenticationError("Refresh token cookie is missing.")

    service = AuthService(db, settings)
    try:
        issued = service.refresh_tokens(
            raw_refresh,
            ip_address=_client_ip(request),
        )
    except AuthenticationError:
        _clear_refresh_cookie(response, settings)
        raise

    _set_refresh_cookie(response, issued.refresh_token, settings)
    return TokenResponse(
        access_token=issued.access_token,
        token_type=issued.token_type,
        expires_in=issued.expires_in,
    )


@router.post("/logout", response_model=MessageResponse, summary="User Logout")
def logout(
    request: Request,
    response: Response,
    credentials: HTTPAuthorizationCredentials | None = Depends(_optional_bearer),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> MessageResponse:
    """Revoke the refresh-token cookie if present and clear the cookie."""
    _verify_csrf_origin(request, settings)
    service = AuthService(db, settings)

    actor: User | None = None
    if credentials is not None and credentials.scheme.lower() == "bearer":
        try:
            actor = service.decode_access_token(credentials.credentials)
        except AuthenticationError:
            actor = None

    raw_refresh = request.cookies.get(settings.refresh_cookie_name)
    if raw_refresh:
        service.logout(
            raw_refresh,
            actor=actor,
            ip_address=_client_ip(request),
        )

    _clear_refresh_cookie(response, settings)
    return MessageResponse(message="Logged out successfully.")


@router.get("/me", response_model=CurrentUserResponse, summary="Get Current User")
def read_current_user(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> User:
    """Return the authenticated user's profile."""
    service = AuthService(db)
    return service.get_current_profile(current_user)
