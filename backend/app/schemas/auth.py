"""Pydantic v2 schemas for authentication and session tokens."""

from pydantic import EmailStr, Field

from app.schemas.common import StrictInputSchema
from app.schemas.user import UserResponse


class LoginRequest(StrictInputSchema):
    """Credentials payload for user login."""

    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)


class TokenResponse(StrictInputSchema):
    """JWT access token response; refresh tokens are delivered via HttpOnly cookies."""

    access_token: str = Field(..., min_length=1)
    token_type: str = Field(default="bearer")
    expires_in: int = Field(..., gt=0, description="Access token lifetime in seconds.")


class CurrentUserResponse(UserResponse):
    """Authenticated user profile returned by /auth/me."""
