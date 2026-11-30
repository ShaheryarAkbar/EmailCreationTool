"""Email provider metadata, encrypted settings, and live connectivity check endpoints."""

from __future__ import annotations

from typing import List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import AdminUser
from app.providers.base import ProvisioningError
from app.providers.registry import (
    PROVIDER_METADATA_MAP,
    build_provider,
    list_provider_descriptors,
    save_provider_config_dict,
)
from app.schemas import ProviderDescriptor, ProviderTestResponse, SaveProviderConfigRequest
from app.security import get_current_admin


router = APIRouter(prefix="/api/providers", tags=["providers"])


@router.get("", response_model=List[ProviderDescriptor])
def get_providers(
    _admin: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    return list_provider_descriptors(db)


@router.put("/{provider_id}/config")
def save_provider_config(
    provider_id: str,
    body: SaveProviderConfigRequest,
    _admin: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    if provider_id not in PROVIDER_METADATA_MAP:
        raise HTTPException(status_code=404, detail="Provider not found")
    save_provider_config_dict(db, provider_id, body.config)
    return {"ok": True, "message": "Provider configuration saved securely"}


@router.post("/{provider_id}/test", response_model=ProviderTestResponse)
async def test_provider(
    provider_id: str,
    _admin: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    try:
        provider = build_provider(provider_id, db=db)
        result = await provider.test_connection()
        return ProviderTestResponse(
            ok=bool(result.get("ok", True)),
            message=str(result.get("message", "Connection successful")),
            details=result.get("details", {}),
        )
    except ProvisioningError as exc:
        return ProviderTestResponse(ok=False, message=str(exc))
    except Exception as exc:
        return ProviderTestResponse(ok=False, message=f"Unexpected error: {exc}")
