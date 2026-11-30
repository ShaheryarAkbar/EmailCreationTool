"""Provider registry, encrypted config lookup, and safe config sanitization."""

from __future__ import annotations

import json
from typing import Any, Dict, List, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import ProviderConfig
from app.providers.base import MailProvider, ProviderMetadata, ProvisioningError
from app.providers.mail_tm import (
    MAIL_GW_METADATA,
    MAIL_TM_METADATA,
    create_mail_gw_provider,
    create_mail_tm_provider,
)
from app.providers.mailcow import MAILCOW_METADATA, MailcowProvider
from app.providers.stalwart import STALWART_METADATA, StalwartProvider
from app.security import vault


PROVIDER_METADATA_MAP: Dict[str, ProviderMetadata] = {
    "mail_tm": MAIL_TM_METADATA,
    "mail_gw": MAIL_GW_METADATA,
    "stalwart": STALWART_METADATA,
    "mailcow": MAILCOW_METADATA,
}


def get_provider_config_dict(db: Session, provider_id: str) -> Dict[str, Any]:
    row = db.scalar(select(ProviderConfig).where(ProviderConfig.provider_id == provider_id))
    if not row:
        return {}
    raw_json = vault.decrypt(row.encrypted_settings_json)
    return json.loads(raw_json) if raw_json else {}


def save_provider_config_dict(db: Session, provider_id: str, config: Dict[str, Any]) -> None:
    if provider_id not in PROVIDER_METADATA_MAP:
        raise ProvisioningError(f"Unknown provider: {provider_id}")
    meta = PROVIDER_METADATA_MAP[provider_id]
    existing = get_provider_config_dict(db, provider_id)
    merged = dict(existing)

    for field in meta.config_fields:
        key = field["key"]
        if key in config:
            val = config[key]
            # Preserve existing secret if UI sent masked/empty placeholder on update
            if field.get("type") == "password" and (val is None or val == "" or val == "••••••••"):
                continue
            merged[key] = val

    encrypted = vault.encrypt(json.dumps(merged))
    row = db.scalar(select(ProviderConfig).where(ProviderConfig.provider_id == provider_id))
    if row:
        row.encrypted_settings_json = encrypted
    else:
        row = ProviderConfig(provider_id=provider_id, encrypted_settings_json=encrypted, is_enabled=True)
        db.add(row)
    db.commit()


def sanitize_config_for_ui(meta: ProviderMetadata, config: Dict[str, Any]) -> Dict[str, Any]:
    secret_keys = {f["key"] for f in meta.config_fields if f.get("type") == "password"}
    safe: Dict[str, Any] = {}
    for k, v in config.items():
        if k in secret_keys:
            safe[k] = "••••••••" if v else ""
        else:
            safe[k] = v
    return safe


def is_provider_configured(meta: ProviderMetadata, config: Dict[str, Any]) -> bool:
    if not meta.requires_config:
        return True
    for field in meta.config_fields:
        if field.get("required") and not config.get(field["key"]):
            return False
    return True


def list_provider_descriptors(db: Session) -> List[Dict[str, Any]]:
    descriptors: List[Dict[str, Any]] = []
    for pid, meta in PROVIDER_METADATA_MAP.items():
        cfg = get_provider_config_dict(db, pid)
        descriptors.append(
            {
                "id": meta.id,
                "name": meta.name,
                "category": meta.category,
                "description": meta.description,
                "cost_summary": meta.cost_summary,
                "limitations": meta.limitations,
                "requires_config": meta.requires_config,
                "supports_inbox_read": meta.supports_inbox_read,
                "config_fields": meta.config_fields,
                "configured": is_provider_configured(meta, cfg),
                "safe_config": sanitize_config_for_ui(meta, cfg),
            }
        )
    return descriptors


def build_provider(provider_id: str, db: Optional[Session] = None, override_config: Optional[Dict[str, Any]] = None) -> MailProvider:
    if provider_id not in PROVIDER_METADATA_MAP:
        raise ProvisioningError(f"Unsupported provider '{provider_id}'")

    cfg = dict(override_config or {})
    if not cfg and db is not None:
        cfg = get_provider_config_dict(db, provider_id)

    if provider_id == "mail_tm":
        return create_mail_tm_provider(cfg)
    if provider_id == "mail_gw":
        return create_mail_gw_provider(cfg)
    if provider_id == "stalwart":
        return StalwartProvider(cfg)
    if provider_id == "mailcow":
        return MailcowProvider(cfg)
    raise ProvisioningError(f"Unsupported provider '{provider_id}'")
