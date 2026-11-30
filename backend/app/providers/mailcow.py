"""Self-hosted Mailcow REST API adapter + IMAP login verification."""

from __future__ import annotations

import asyncio
from typing import Any, Dict, List, Optional

import httpx

from app.providers.base import (
    AddressConflictError,
    InboxMessage,
    MailProvider,
    ProviderMetadata,
    ProvisionResult,
    ProvisioningError,
    fetch_imap_message_detail,
    fetch_imap_messages,
    verify_imap_login,
)


MAILCOW_METADATA = ProviderMetadata(
    id="mailcow",
    name="Mailcow (Self-Hosted REST API)",
    category="self_hosted",
    description="Self-hosted open-source Mailcow suite using /api/v1/add/mailbox and IMAP verification.",
    cost_summary="$0 software (GPLv3). Requires your own domain (~$10–15/yr) and VPS (~$6+/mo) running Mailcow.",
    limitations="Requires a running Mailcow server with API read/write key enabled.",
    requires_config=True,
    supports_inbox_read=True,
    config_fields=[
        {"key": "base_url", "label": "Mailcow URL", "type": "url", "required": True, "placeholder": "https://mail.yourdomain.com"},
        {"key": "domain", "label": "Mail Domain", "type": "text", "required": True, "placeholder": "yourdomain.com"},
        {"key": "api_key", "label": "Mailcow API Key", "type": "password", "required": True, "placeholder": "X-API-Key secret"},
        {"key": "quota_mb", "label": "Mailbox Quota (MB)", "type": "number", "required": False, "default": 1024},
        {"key": "imap_host", "label": "IMAP Host", "type": "text", "required": True, "placeholder": "mail.yourdomain.com"},
        {"key": "imap_port", "label": "IMAP Port", "type": "number", "required": False, "default": 993},
        {"key": "imap_ssl", "label": "Use IMAP SSL/TLS", "type": "boolean", "required": False, "default": True},
        {"key": "verify_ssl_cert", "label": "Verify HTTPS TLS Certificate", "type": "boolean", "required": False, "default": True},
    ],
)


class MailcowProvider(MailProvider):
    metadata = MAILCOW_METADATA

    def __init__(self, config: Dict[str, Any]):
        self.base_url = str(config.get("base_url") or "").rstrip("/")
        self.domain = str(config.get("domain") or "").strip().lower()
        self.api_key = str(config.get("api_key") or "")
        self.quota_mb = int(config.get("quota_mb") or 1024)
        self.imap_host = str(config.get("imap_host") or "").strip()
        self.imap_port = int(config.get("imap_port") or 993)
        self.imap_ssl = bool(config.get("imap_ssl", True))
        self.verify_ssl_cert = bool(config.get("verify_ssl_cert", True))

    def _validate_config(self) -> None:
        if not self.base_url or not self.domain or not self.api_key:
            raise ProvisioningError("Mailcow requires base_url, domain, and api_key")

    async def test_connection(self) -> Dict[str, Any]:
        self._validate_config()
        async with httpx.AsyncClient(timeout=15.0, verify=self.verify_ssl_cert) as client:
            resp = await client.get(
                f"{self.base_url}/api/v1/get/domain/{self.domain}",
                headers={"X-API-Key": self.api_key},
            )
            if resp.status_code == 200:
                return {"ok": True, "message": f"Connected to Mailcow API for domain {self.domain}"}
            raise ProvisioningError(f"Mailcow API check failed (HTTP {resp.status_code}): {resp.text[:200]}")

    async def provision_and_verify(self, local_part: str, password: str) -> ProvisionResult:
        self._validate_config()
        address = f"{local_part.lower()}@{self.domain}"
        payload = {
            "local_part": local_part.lower(),
            "domain": self.domain,
            "name": local_part,
            "quota": str(self.quota_mb),
            "password": password,
            "password2": password,
            "active": "1",
            "force_pw_update": "0",
            "tls_enforce_in": "1",
            "tls_enforce_out": "1",
        }

        async with httpx.AsyncClient(timeout=20.0, verify=self.verify_ssl_cert) as client:
            resp = await client.post(
                f"{self.base_url}/api/v1/add/mailbox",
                json=payload,
                headers={"X-API-Key": self.api_key, "Content-Type": "application/json"},
            )
            if resp.status_code not in (200, 201):
                raise ProvisioningError(f"Mailcow API error (HTTP {resp.status_code}): {resp.text[:250]}")

            data = resp.json()
            entries = data if isinstance(data, list) else [data]
            first = entries[0] if entries else {}
            if first.get("type") != "success":
                msg = str(first.get("msg") or resp.text)
                if "exists" in msg.lower():
                    raise AddressConflictError(f"Mailbox {address} already exists")
                raise ProvisioningError(f"Mailcow rejected mailbox creation: {msg[:250]}")

            # Verify via IMAP login (or API lookup if imap_host omitted)
            if self.imap_host:
                note = await asyncio.to_thread(
                    verify_imap_login,
                    self.imap_host,
                    self.imap_port,
                    self.imap_ssl,
                    address,
                    password,
                )
            else:
                check = await client.get(
                    f"{self.base_url}/api/v1/get/mailbox/{address}",
                    headers={"X-API-Key": self.api_key},
                )
                if check.status_code != 200 or address not in check.text.lower():
                    raise ProvisioningError("Mailcow mailbox created, but API lookup verification failed")
                note = "Verified via Mailcow API mailbox lookup"

            return ProvisionResult(
                email_address=address,
                provider_account_id=address,
                verified=True,
                verification_note=note,
            )

    async def list_messages(
        self,
        email_address: str,
        password: str,
        cached_token: Optional[str] = None,
    ) -> List[InboxMessage]:
        if not self.imap_host:
            raise ProvisioningError("Configure IMAP Host in Mailcow settings to read messages")
        return await asyncio.to_thread(
            fetch_imap_messages,
            self.imap_host,
            self.imap_port,
            self.imap_ssl,
            email_address,
            password,
        )

    async def get_message(
        self,
        email_address: str,
        password: str,
        message_id: str,
        cached_token: Optional[str] = None,
    ) -> InboxMessage:
        if not self.imap_host:
            raise ProvisioningError("Configure IMAP Host in Mailcow settings to read messages")
        return await asyncio.to_thread(
            fetch_imap_message_detail,
            self.imap_host,
            self.imap_port,
            self.imap_ssl,
            email_address,
            password,
            message_id,
        )
