"""Application configuration with local-first key management."""

from __future__ import annotations

import os
import secrets
from pathlib import Path
from typing import List

from cryptography.fernet import Fernet
from pydantic_settings import BaseSettings, SettingsConfigDict


PROJECT_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_DATA_DIR = PROJECT_ROOT / "data"
FRONTEND_DIST_DIR = PROJECT_ROOT / "frontend" / "dist"


def _read_or_create_secret(file_path: Path, generator) -> str:
    file_path.parent.mkdir(parents=True, exist_ok=True)
    if file_path.exists():
        value = file_path.read_text(encoding="utf-8").strip()
        if value:
            return value
    value = generator()
    file_path.write_text(value, encoding="utf-8")
    try:
        os.chmod(file_path, 0o600)
    except OSError:
        # Windows ACLs handle user-scoped permissions differently; ignore chmod errors.
        pass
    return value


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(PROJECT_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "BulkMail & Number Vault"
    app_host: str = "127.0.0.1"
    app_port: int = 8000
    data_dir: Path = DEFAULT_DATA_DIR
    database_url: str = ""

    admin_username: str = "admin"
    admin_password: str = ""

    app_encryption_key: str = ""
    app_jwt_secret: str = ""
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 720

    cors_origins: str = (
        "http://127.0.0.1:5173,http://localhost:5173,"
        "http://127.0.0.1:8000,http://localhost:8000,"
        "https://shaheryarakbar.github.io"
    )

    def ensure_paths_and_secrets(self) -> None:
        self.data_dir = Path(self.data_dir)
        self.data_dir.mkdir(parents=True, exist_ok=True)
        if not self.database_url:
            db_path = (self.data_dir / "vault.db").resolve()
            self.database_url = f"sqlite:///{db_path.as_posix()}"
        if not self.app_encryption_key:
            self.app_encryption_key = _read_or_create_secret(
                self.data_dir / "master.key",
                lambda: Fernet.generate_key().decode("ascii"),
            )
        if not self.app_jwt_secret:
            self.app_jwt_secret = _read_or_create_secret(
                self.data_dir / "jwt.key",
                lambda: secrets.token_urlsafe(48),
            )

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()
settings.ensure_paths_and_secrets()
