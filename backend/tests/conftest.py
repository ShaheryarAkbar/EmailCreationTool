"""Pytest fixtures providing isolated temporary SQLite databases."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker

from app.database import Base, create_sqlite_engine, get_db
from app.main import app
from app.routers import provisioning as provisioning_router


@pytest.fixture()
def test_db_factory(tmp_path):
    db_file = tmp_path / "test_vault.db"
    engine = create_sqlite_engine(f"sqlite:///{db_file.as_posix()}")
    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(
        bind=engine, autoflush=False, autocommit=False, expire_on_commit=False
    )
    yield TestingSessionLocal
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


@pytest.fixture()
def client(test_db_factory, monkeypatch):
    def _override_get_db():
        db = test_db_factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_get_db
    monkeypatch.setattr(provisioning_router, "SessionLocal", test_db_factory)

    with TestClient(app) as tc:
        yield tc

    app.dependency_overrides.clear()
