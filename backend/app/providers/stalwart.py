"""Self-hosted Stalwart Mail Server adapter (REST Management API + IMAP/JMAP verification)."""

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


STALWART_METADATA = ProviderMetadata(
    id="stalwart",
    name="Stalwart Mail Server (Self-Hosted)",
    category="self_hosted",
    description="Open-source all-in-one mail server (runs natively on Windows or Linux/Docker). Creates permanent mailboxes on your own domain.",
    cost_summary="$0 software (Apache-2.0/AGPL). Requires your own domain (~$10–15/yr) and public IP/VPS (~$4–6/mo) for internet email delivery.",
    limitations="Requires running your own Stalwart instance with DNS (MX/SPF/DKIM/DMARC) configured.",
    requires_config=True,
    supports_inbox_read=True,
    config_fields=[
        {"key": "base_url", "label": "Stalwart Base URL", "type": "url", "required": True, "placeholder": "https://mail.yourdomain.com"},
        {"key": "domain", "label": "Mail Domain", "type": "text", "required": True, "placeholder": "yourdomain.com"},
        {"key": "admin_username", "label": "Admin Username", "type": "text", "required": False, "placeholder": "admin"},
        {"key": "admin_secret", "label": "Admin Password or Bearer Token", "type": "password", "required": True, "placeholder": "Admin password or API token"},
        {"key": "auth_mode", "label": "Auth Mode (basic or bearer)", "type": "select", "options": ["basic", "bearer"], "default": "basic"},
        {"key": "imap_host", "label": "IMAP Host (for live login verification)", "type": "text", "required": False, "placeholder": "mail.yourdomain.com"},
        {"key": "imap_port", "label": "IMAP Port", "type": "number", "required": False, "default": 993},
        {"key": "imap_ssl", "label": "Use IMAP SSL/TLS", "type": "boolean", "required": False, "default": True},
        {"key": "verify_ssl_cert", "label": "Verify HTTPS TLS Certificate", "type": "boolean", "required": False, "default": True},
    ],
)


class StalwartProvider(MailProvider):
    metadata = STALWART_METADATA

    def __init__(self, config: Dict[str, Any]):
        self.base_url = str(config.get("base_url") or "").rstrip("/")
        self.domain = str(config.get("domain") or "").strip().lower()
        self.admin_username = str(config.get("admin_username") or "admin").strip()
        self.admin_secret = str(config.get("admin_secret") or "")
        self.auth_mode = str(config.get("auth_mode") or "basic").lower()
        self.imap_host = str(config.get("imap_host") or "").strip()
        self.imap_port = int(config.get("imap_port") or 993)
        self.imap_ssl = bool(config.get("imap_ssl", True))
        self.verify_ssl_cert = bool(config.get("verify_ssl_cert", True))

    def _validate_config(self) -> None:
        if not self.base_url or not self.domain or not self.admin_secret:
            raise ProvisioningError("Stalwart requires base_url, domain, and admin_secret")

    def _admin_request_kwargs(self) -> Dict[str, Any]:
        if self.auth_mode == "bearer":
            return {"headers": {"Authorization": f"Bearer {self.admin_secret}", "Content-Type": "application/json"}}
        return {"auth": (self.admin_username, self.admin_secret), "headers": {"Content-Type": "application/json"}}

    async def test_connection(self) -> Dict[str, Any]:
        self._validate_config()
        async with httpx.AsyncClient(timeout=15.0, verify=self.verify_ssl_cert) as client:
            resp = await client.get(f"{self.base_url}/api/principal?limit=1", **self._admin_request_kwargs())
            if resp.status_code in (200, 204):
                return {"ok": True, "message": f"Connected to Stalwart at {self.base_url} for domain {self.domain}"}
            raise ProvisioningError(f"Stalwart connection failed (HTTP {resp.status_code}): {resp.text[:200]}")

    async def provision_and_verify(self, local_part: str, password: str) -> ProvisionResult:
        self._validate_config()
        address = f"{local_part.lower()}@{self.domain}"
        payload = {
            "type": "individual",
            "name": address,
            "description": f"Provisioned for {local_part}",
            "secrets": [password],
            "emails": [address],
            "roles": ["user"],
        }

        async with httpx.AsyncClient(timeout=20.0, verify=self.verify_ssl_cert) as client:
            resp = await client.post(
                f"{self.base_url}/api/principal",
                json=payload,
                **self._admin_request_kwargs(),
            )
            if resp.status_code == 409 or "already exists" in resp.text.lower():
                raise AddressConflictError(f"Principal {address} already exists")
            if resp.status_code not in (200, 201, 204):
                raise ProvisioningError(f"Stalwart principal creation failed (HTTP {resp.status_code}): {resp.text[:250]}")

            # Verify principal login via IMAP if configured, otherwise via JMAP session endpoint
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
                jmap_resp = await client.get(
                    f"{self.base_url}/.well-known/jmap",
                    auth=(address, password),
                )
                if jmap_resp.status_code != 200:
                    raise ProvisioningError(
                        f"Stalwart account created, but JMAP login verification failed (HTTP {jmap_resp.status_code})"
                    )
                note = "Verified via Stalwart JMAP session authentication"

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
            raise ProvisioningError("Configure IMAP Host in Stalwart settings to read messages from the dashboard")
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
            raise ProvisioningError("Configure IMAP Host in Stalwart settings to read messages")
        return await asyncio.to_thread(
            fetch_imap_message_detail,
            self.imap_host,
            self.imap_port,
            self.imap_ssl,
            email_address,
            password,
            message_id,
        )
