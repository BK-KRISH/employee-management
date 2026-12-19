"""Domain exceptions raised by the backend service layer."""


class ServiceError(Exception):
    """Base exception for service-layer errors."""

    def __init__(self, message: str) -> None:
        self.message = message
        super().__init__(message)


class AuthenticationError(ServiceError):
    """Raised when credentials or tokens are invalid, expired, or revoked."""


class AuthorizationError(ServiceError):
    """Raised when an actor lacks permission for the requested operation."""


class NotFoundError(ServiceError):
    """Raised when a requested resource does not exist."""


class ConflictError(ServiceError):
    """Raised when an operation violates a uniqueness or state constraint."""


class BusinessValidationError(ServiceError):
    """Raised when business rules or state transitions are violated."""
