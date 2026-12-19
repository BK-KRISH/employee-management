"""Repository for RefreshToken data access and revocation operations."""

from datetime import datetime, timezone
from uuid import UUID

from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from app.models.refresh_token import RefreshToken


class RefreshTokenRepository:
    """Encapsulates SQLAlchemy 2.x queries for hashed RefreshToken entities."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def create(
        self,
        *,
        user_id: UUID,
        token_hash: str,
        expires_at: datetime,
    ) -> RefreshToken:
        """Persist a hashed refresh token record."""
        record = RefreshToken(
            user_id=user_id,
            token_hash=token_hash,
            expires_at=expires_at,
        )
        self.db.add(record)
        self.db.commit()
        self.db.refresh(record)
        return record

    def get_by_token_hash(self, token_hash: str) -> RefreshToken | None:
        """Fetch a refresh token record by its unique hash."""
        stmt = select(RefreshToken).where(RefreshToken.token_hash == token_hash)
        return self.db.scalar(stmt)

    def get_by_id(self, token_id: UUID) -> RefreshToken | None:
        """Fetch a refresh token record by primary key."""
        stmt = select(RefreshToken).where(RefreshToken.id == token_id)
        return self.db.scalar(stmt)

    def revoke(
        self,
        token: RefreshToken,
        *,
        revoked_at: datetime | None = None,
    ) -> RefreshToken:
        """Mark a single refresh token as revoked."""
        token.revoked_at = revoked_at or datetime.now(timezone.utc)
        self.db.commit()
        self.db.refresh(token)
        return token

    def revoke_all_for_user(
        self,
        user_id: UUID,
        *,
        revoked_at: datetime | None = None,
    ) -> int:
        """Revoke all active refresh tokens belonging to a user."""
        timestamp = revoked_at or datetime.now(timezone.utc)
        stmt = (
            update(RefreshToken)
            .where(
                RefreshToken.user_id == user_id,
                RefreshToken.revoked_at.is_(None),
            )
            .values(revoked_at=timestamp)
            .execution_options(synchronize_session=False)
        )
        result = self.db.execute(stmt)
        self.db.commit()
        return int(result.rowcount or 0)

    def delete_expired(self, *, now: datetime | None = None) -> int:
        """Remove refresh tokens whose expiration timestamp has passed."""
        cutoff = now or datetime.now(timezone.utc)
        stmt = (
            delete(RefreshToken)
            .where(RefreshToken.expires_at < cutoff)
            .execution_options(synchronize_session=False)
        )
        result = self.db.execute(stmt)
        self.db.commit()
        return int(result.rowcount or 0)
