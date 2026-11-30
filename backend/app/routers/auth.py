"""Admin authentication & first-run setup endpoints."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models import AdminUser
from app.schemas import (
    AuthLoginRequest,
    AuthSetupRequest,
    AuthStatusResponse,
    AuthTokenResponse,
    ChangePasswordRequest,
)
from app.security import (
    create_access_token,
    decode_access_token,
    get_current_admin,
    hash_password,
    verify_password,
)


router = APIRouter(prefix="/api/auth", tags=["auth"])
_OPTIONAL_BEARER = HTTPBearer(auto_error=False)


def _admin_count(db: Session) -> int:
    return int(db.scalar(select(func.count(AdminUser.id))) or 0)


@router.get("/status", response_model=AuthStatusResponse)
def auth_status(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(_OPTIONAL_BEARER),
    db: Session = Depends(get_db),
):
    count = _admin_count(db)
    if count == 0 and settings.admin_password:
        # Auto-bootstrap admin from .env if explicitly configured
        user = AdminUser(
            username=settings.admin_username,
            password_hash=hash_password(settings.admin_password),
        )
        db.add(user)
        db.commit()
        count = 1

    setup_required = count == 0
    if not credentials:
        return AuthStatusResponse(setup_required=setup_required, authenticated=False)

    try:
        payload = decode_access_token(credentials.credentials)
        user = db.get(AdminUser, int(payload["sub"]))
        if not user:
            return AuthStatusResponse(setup_required=setup_required, authenticated=False)
        return AuthStatusResponse(
            setup_required=setup_required,
            authenticated=True,
            username=user.username,
        )
    except HTTPException:
        return AuthStatusResponse(setup_required=setup_required, authenticated=False)


@router.post("/setup", response_model=AuthTokenResponse)
def setup_admin(body: AuthSetupRequest, db: Session = Depends(get_db)):
    if _admin_count(db) > 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Admin account already exists. Please sign in.",
        )
    username = body.username.strip()
    user = AdminUser(username=username, password_hash=hash_password(body.password))
    db.add(user)
    db.commit()
    db.refresh(user)
    token = create_access_token(user.id, user.username)
    return AuthTokenResponse(
        access_token=token,
        username=user.username,
        expires_in_minutes=settings.jwt_expire_minutes,
    )


@router.post("/login", response_model=AuthTokenResponse)
def login(body: AuthLoginRequest, db: Session = Depends(get_db)):
    user = db.scalar(select(AdminUser).where(AdminUser.username == body.username.strip()))
    if not user or not verify_password(body.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password",
        )
    token = create_access_token(user.id, user.username)
    return AuthTokenResponse(
        access_token=token,
        username=user.username,
        expires_in_minutes=settings.jwt_expire_minutes,
    )


@router.post("/change-password")
def change_password(
    body: ChangePasswordRequest,
    current_admin: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    if not verify_password(body.current_password, current_admin.password_hash):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Current password is incorrect")
    current_admin.password_hash = hash_password(body.new_password)
    db.commit()
    return {"ok": True, "message": "Admin password updated"}
