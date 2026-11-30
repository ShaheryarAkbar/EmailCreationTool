"""Encryption, password hashing, JWT auth, secret generation, and log redaction."""

from __future__ import annotations

import base64
import hashlib
import hmac
import logging
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional

import jwt
from cryptography.fernet import Fernet, InvalidToken
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db


_BEARER_SCHEME = HTTPBearer(auto_error=False)

_SENSITIVE_PATTERNS = [
    re.compile(r'(?i)(Bearer\s+)[A-Za-z0-9\-_\.]+'),
    re.compile(r'(?i)("?(?:password|secret|token|api_key|encrypted_password)"?\s*:\s*)"([^"]+)"'),
    re.compile(r'(?i)(password|passwd|secret|token|api_key|apikey|authorization|master\.key)\s*([:=])\s*(?!Bearer\b)([^\s,;]+)'),
]


class SecretRedactingFilter(logging.Filter):
    """Prevents passwords, tokens, and API secrets from leaking into log output."""

    @staticmethod
    def redact(text: str) -> str:
        result = text
        result = _SENSITIVE_PATTERNS[0].sub(r"\1[REDACTED]", result)
        result = _SENSITIVE_PATTERNS[1].sub(r'\1"[REDACTED]"', result)
        result = _SENSITIVE_PATTERNS[2].sub(r"\1\2[REDACTED]", result)
        return result

    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.msg, str):
            record.msg = self.redact(record.msg)
        if record.args:
            if isinstance(record.args, tuple):
                record.args = tuple(
                    self.redact(arg) if isinstance(arg, str) else arg for arg in record.args
                )
            elif isinstance(record.args, dict):
                record.args = {
                    k: self.redact(v) if isinstance(v, str) else v
                    for k, v in record.args.items()
                }
        return True


def install_log_redaction() -> None:
    redactor = SecretRedactingFilter()
    root = logging.getLogger()
    root.addFilter(redactor)
    for logger_name in ("uvicorn", "uvicorn.error", "uvicorn.access", "httpx", "httpcore"):
        lg = logging.getLogger(logger_name)
        lg.addFilter(redactor)
    # Reduce noisy httpx request logs
    logging.getLogger("httpx").setLevel(logging.WARNING)
    logging.getLogger("httpcore").setLevel(logging.WARNING)


class CipherVault:
    """Authenticated symmetric encryption (Fernet AES-128-CBC + HMAC-SHA256)."""

    def __init__(self, key: str):
        raw_key = key.encode("utf-8") if isinstance(key, str) else key
        try:
            self._fernet = Fernet(raw_key)
        except Exception:
            # Allow arbitrary passphrases/platform-generated secrets (e.g. Render generateValue)
            derived = base64.urlsafe_b64encode(hashlib.sha256(raw_key).digest())
            self._fernet = Fernet(derived)

    def encrypt(self, plaintext: str) -> str:
        if plaintext is None:
            raise ValueError("Cannot encrypt None")
        return self._fernet.encrypt(plaintext.encode("utf-8")).decode("ascii")

    def decrypt(self, ciphertext: str) -> str:
        if not ciphertext:
            return ""
        try:
            return self._fernet.decrypt(ciphertext.encode("ascii")).decode("utf-8")
        except InvalidToken as exc:
            raise ValueError("Unable to decrypt credential: invalid key or corrupted ciphertext") from exc


vault = CipherVault(settings.app_encryption_key)


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    iterations = 150_000
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
    return f"pbkdf2_sha256${iterations}${base64.b64encode(salt).decode('ascii')}${base64.b64encode(dk).decode('ascii')}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        scheme, iter_str, salt_b64, dk_b64 = stored_hash.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        iterations = int(iter_str)
        salt = base64.b64decode(salt_b64.encode("ascii"))
        expected_dk = base64.b64decode(dk_b64.encode("ascii"))
        actual_dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
        return hmac.compare_digest(actual_dk, expected_dk)
    except Exception:
        return False


def generate_secure_password(length: int = 18) -> str:
    """Generate a high-entropy password with guaranteed character class diversity."""
    if length < 12:
        length = 12
    lower = "abcdefghijkmnopqrstuvwxyz"
    upper = "ABCDEFGHJKLMNPQRSTUVWXYZ"
    digits = "23456789"
    symbols = "!@#$%^&*-_=+"
    all_chars = lower + upper + digits + symbols

    chars = [
        secrets.choice(lower),
        secrets.choice(upper),
        secrets.choice(digits),
        secrets.choice(symbols),
    ]
    chars.extend(secrets.choice(all_chars) for _ in range(length - 4))
    secrets.SystemRandom().shuffle(chars)
    return "".join(chars)


def create_access_token(user_id: int, username: str) -> str:
    now = datetime.now(timezone.utc)
    payload: Dict[str, Any] = {
        "sub": str(user_id),
        "username": username,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=settings.jwt_expire_minutes)).timestamp()),
    }
    return jwt.encode(payload, settings.app_jwt_secret, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> Dict[str, Any]:
    try:
        return jwt.decode(token, settings.app_jwt_secret, algorithms=[settings.jwt_algorithm])
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session token",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc


def get_current_admin(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(_BEARER_SCHEME),
    db: Session = Depends(get_db),
):
    from app.models import AdminUser

    token = credentials.credentials if credentials else request.query_params.get("token")
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
            headers={"WWW-Authenticate": "Bearer"},
        )
    payload = decode_access_token(token)
    user_id = int(payload["sub"])
    user = db.get(AdminUser, user_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Admin account not found")
    return user
