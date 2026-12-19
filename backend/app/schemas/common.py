"""Shared Pydantic v2 schema conventions and generic response structures."""

from typing import Generic, TypeVar

from pydantic import BaseModel, ConfigDict, Field

T = TypeVar("T")


class StrictInputSchema(BaseModel):
    """Base schema for request payloads with whitespace normalization."""

    model_config = ConfigDict(str_strip_whitespace=True)


class ORMBaseSchema(BaseModel):
    """Base schema for ORM-backed response models."""

    model_config = ConfigDict(from_attributes=True)


class MessageResponse(BaseModel):
    """Standardized message response for non-resource operations."""

    status: str = Field(default="ok", description="Operation status indicator.")
    message: str = Field(..., description="Human-readable outcome message.")


class PaginatedResponse(BaseModel, Generic[T]):
    """Standardized paginated list response."""

    items: list[T] = Field(default_factory=list)
    total: int = Field(..., ge=0, description="Total matching records.")
    limit: int = Field(..., ge=1, description="Maximum items returned per page.")
    offset: int = Field(..., ge=0, description="Number of items skipped.")
