"""Synchronous SQLAlchemy 2.0 engine, session factory, and connectivity helpers."""

from collections.abc import Generator

from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings


def _build_engine() -> Engine | None:
    """Create a synchronous SQLAlchemy engine when DATABASE_URL is configured."""
    settings = get_settings()
    if not settings.database_url:
        return None

    return create_engine(
        settings.database_url,
        pool_pre_ping=True,
        pool_size=5,
        max_overflow=10,
        pool_recycle=1800,
        echo=False,
    )


engine: Engine | None = _build_engine()

SessionLocal = sessionmaker(
    bind=engine,
    autocommit=False,
    autoflush=False,
    expire_on_commit=False,
)


def get_db() -> Generator[Session, None, None]:
    """Yield a synchronous SQLAlchemy session and ensure it closes cleanly."""
    if engine is None:
        raise RuntimeError("Database is not configured. Set DATABASE_URL in environment.")

    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def check_database_connectivity() -> bool:
    """Verify PostgreSQL connectivity using a lightweight SELECT 1 query."""
    if engine is None:
        return False

    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
        return True
    except SQLAlchemyError:
        return False
