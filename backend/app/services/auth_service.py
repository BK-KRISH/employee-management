"""Authentication, password hashing, and JWT/refresh-token lifecycle service."""

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import hashlib
import secrets
from uuid import UUID

import jwt
from jwt import InvalidTokenError
from pwdlib import PasswordHash
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.exceptions import AuthenticationError
from app.models.user import User
from app.repositories.refresh_token_repository import RefreshTokenRepository
from app.repositories.user_repository import UserRepository
from app.services.activity_log_service import ActivityLogService


@dataclass(frozen=True)
class IssuedAuthTokens:
    """Internal token pair returned by AuthService before cookie/JSON splitting."""

    access_token: str
    refresh_token: str
    expires_in: int
    token_type: str = "bearer"

_password_hasher = PasswordHash.recommended()


def hash_password(plain_password: str) -> str:
    """Hash a plaintext password using Argon2id."""
    return _password_hasher.hash(plain_password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a plaintext password against a stored password hash."""
    return _password_hasher.verify(plain_password, password_hash)


def hash_refresh_token(raw_token: str) -> str:
    """Compute SHA-256 hex digest of a raw refresh token."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def _ensure_utc(dt: datetime) -> datetime:
    """Normalize naive datetimes (e.g. from SQLite) to UTC-aware datetimes."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


class AuthService:
    """Handles login, token issuance/rotation, revocation, and JWT validation."""

    def __init__(self, db: Session, settings: Settings | None = None) -> None:
        self.db = db
        self.settings = settings or get_settings()
        self.user_repo = UserRepository(db)
        self.token_repo = RefreshTokenRepository(db)
        self.activity_service = ActivityLogService(db)

    def _get_jwt_secret(self) -> str:
        """Return configured JWT secret key or fail securely."""
        if not self.settings.jwt_secret_key:
            raise RuntimeError("JWT_SECRET_KEY is not configured in environment.")
        return self.settings.jwt_secret_key

    def create_access_token(self, user: User) -> tuple[str, int]:
        """Generate a signed short-lived JWT access token and its TTL in seconds."""
        ttl_minutes = self.settings.access_token_expire_minutes
        expires_delta = timedelta(minutes=ttl_minutes)
        now = datetime.now(timezone.utc)
        payload = {
            "sub": str(user.id),
            "role": user.role.value,
            "type": "access",
            "iat": now,
            "exp": now + expires_delta,
        }
        token = jwt.encode(
            payload,
            self._get_jwt_secret(),
            algorithm=self.settings.jwt_algorithm,
        )
        return token, ttl_minutes * 60

    def _issue_token_pair(self, user: User) -> IssuedAuthTokens:
        """Issue a new JWT access token and persist a hashed refresh token."""
        access_token, expires_in = self.create_access_token(user)
        raw_refresh_token = secrets.token_urlsafe(48)
        token_hash = hash_refresh_token(raw_refresh_token)
        expires_at = datetime.now(timezone.utc) + timedelta(
            days=self.settings.refresh_token_expire_days
        )
        self.token_repo.create(
            user_id=user.id,
            token_hash=token_hash,
            expires_at=expires_at,
        )
        return IssuedAuthTokens(
            access_token=access_token,
            refresh_token=raw_refresh_token,
            token_type="bearer",
            expires_in=expires_in,
        )

    def login(
        self,
        email: str,
        password: str,
        *,
        ip_address: str | None = None,
    ) -> IssuedAuthTokens:
        """Authenticate a user by email and password and issue token pair."""
        user = self.user_repo.get_by_email(email)
        if user is None or not verify_password(password, user.password_hash):
            raise AuthenticationError("Invalid email or password.")
        if not user.is_active:
            raise AuthenticationError("User account is inactive.")

        tokens = self._issue_token_pair(user)
        self.activity_service.log_event(
            actor_id=user.id,
            action="LOGIN_SUCCESS",
            entity_type="auth",
            entity_id=user.id,
            details={"email": user.email},
            ip_address=ip_address,
        )
        return tokens

    def decode_access_token(self, token: str) -> User:
        """Validate a JWT access token and return the active authenticated User."""
        try:
            payload = jwt.decode(
                token,
                self._get_jwt_secret(),
                algorithms=[self.settings.jwt_algorithm],
            )
        except InvalidTokenError as exc:
            raise AuthenticationError("Invalid or expired access token.") from exc

        if payload.get("type") != "access" or "sub" not in payload:
            raise AuthenticationError("Invalid access token payload.")

        try:
            user_id = UUID(str(payload["sub"]))
        except ValueError as exc:
            raise AuthenticationError("Invalid access token subject.") from exc

        user = self.user_repo.get_by_id(user_id)
        if user is None:
            raise AuthenticationError("User not found.")
        if not user.is_active:
            raise AuthenticationError("User account is inactive.")
        return user

    def refresh_tokens(
        self,
        raw_refresh_token: str,
        *,
        ip_address: str | None = None,
    ) -> IssuedAuthTokens:
        """Validate and rotate a refresh token, issuing a new token pair."""
        token_hash = hash_refresh_token(raw_refresh_token)
        stored = self.token_repo.get_by_token_hash(token_hash)
        if stored is None:
            raise AuthenticationError("Invalid refresh token.")
        if stored.revoked_at is not None:
            raise AuthenticationError("Refresh token has been revoked.")
        if _ensure_utc(stored.expires_at) <= datetime.now(timezone.utc):
            raise AuthenticationError("Refresh token has expired.")

        user = self.user_repo.get_by_id(stored.user_id)
        if user is None or not user.is_active:
            raise AuthenticationError("User account is inactive or unavailable.")

        self.token_repo.revoke(stored)
        tokens = self._issue_token_pair(user)
        self.activity_service.log_event(
            actor_id=user.id,
            action="TOKEN_REFRESHED",
            entity_type="auth",
            entity_id=user.id,
            ip_address=ip_address,
        )
        return tokens

    def logout(
        self,
        raw_refresh_token: str,
        *,
        actor: User | None = None,
        ip_address: str | None = None,
    ) -> None:
        """Revoke the provided refresh token and record logout event."""
        token_hash = hash_refresh_token(raw_refresh_token)
        stored = self.token_repo.get_by_token_hash(token_hash)
        if stored is not None and stored.revoked_at is None:
            self.token_repo.revoke(stored)

        actor_id = actor.id if actor is not None else (stored.user_id if stored else None)
        if actor_id is not None:
            self.activity_service.log_event(
                actor_id=actor_id,
                action="LOGOUT",
                entity_type="auth",
                entity_id=actor_id,
                ip_address=ip_address,
            )

    def get_current_profile(self, current_user: User) -> User:
        """Return the authenticated active user's profile."""
        if not current_user.is_active:
            raise AuthenticationError("User account is inactive.")
        return current_user
