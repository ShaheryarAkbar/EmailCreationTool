"""Mail.tm and Mail.gw open REST API adapters (free, zero-setup, receive-capable mailboxes)."""

from __future__ import annotations

import asyncio
import random
from typing import Any, Dict, List, Optional

import httpx

from app.providers.base import (
    AddressConflictError,
    InboxMessage,
    MailProvider,
    ProviderMetadata,
    ProvisionResult,
    ProvisioningError,
    RateLimitError,
)


class HydraMailRestProvider(MailProvider):
    """Shared client for Mail.tm / Mail.gw compatible Hydra REST mail APIs."""

    def __init__(self, base_url: str, metadata: ProviderMetadata):
        self.base_url = base_url.rstrip("/")
        self.metadata = metadata

    async def _request_with_backoff(
        self,
        client: httpx.AsyncClient,
        method: str,
        path: str,
        **kwargs,
    ) -> httpx.Response:
        url = f"{self.base_url}{path}"
        last_exc: Optional[Exception] = None
        for attempt in range(4):
            try:
                resp = await client.request(method, url, **kwargs)
                if resp.status_code == 429:
                    retry_after = float(resp.headers.get("Retry-After", 1.5 * (attempt + 1)))
                    await asyncio.sleep(min(retry_after, 10.0))
                    continue
                return resp
            except httpx.HTTPError as exc:
                last_exc = exc
                await asyncio.sleep(0.8 * (attempt + 1))
        if last_exc:
            raise ProvisioningError(f"Network error contacting {self.metadata.name}: {last_exc}") from last_exc
        raise RateLimitError(f"{self.metadata.name} rate limit exceeded after retries")

    async def get_active_domains(self, client: httpx.AsyncClient) -> List[str]:
        resp = await self._request_with_backoff(client, "GET", "/domains")
        if resp.status_code != 200:
            raise ProvisioningError(f"Failed to fetch domains from {self.metadata.name} (HTTP {resp.status_code})")
        data = resp.json()
        members = data.get("hydra:member", [])
        domains = [
            m["domain"]
            for m in members
            if m.get("isActive") and not m.get("isPrivate") and m.get("domain")
        ]
        if not domains:
            raise ProvisioningError(f"No active public domains returned by {self.metadata.name}")
        return domains

    async def test_connection(self) -> Dict[str, Any]:
        async with httpx.AsyncClient(timeout=15.0) as client:
            domains = await self.get_active_domains(client)
            return {
                "ok": True,
                "message": f"Connected to {self.metadata.name}. Active domain(s): {', '.join(domains)}",
                "details": {"domains": domains},
            }

    async def provision_and_verify(self, local_part: str, password: str) -> ProvisionResult:
        async with httpx.AsyncClient(timeout=20.0) as client:
            domains = await self.get_active_domains(client)
            domain = random.choice(domains)
            address = f"{local_part.lower()}@{domain}"

            create_resp = await self._request_with_backoff(
                client,
                "POST",
                "/accounts",
                json={"address": address, "password": password},
                headers={"Content-Type": "application/json"},
            )

            if create_resp.status_code == 422:
                body_text = create_resp.text.lower()
                if "already used" in body_text or "exists" in body_text or "unique" in body_text:
                    raise AddressConflictError(f"Address {address} already exists")
                raise ProvisioningError(f"Account rejected by {self.metadata.name}: {create_resp.text[:250]}")
            if create_resp.status_code not in (200, 201):
                raise ProvisioningError(
                    f"Account creation failed on {self.metadata.name} (HTTP {create_resp.status_code})"
                )

            created_data = create_resp.json()
            account_id = str(created_data.get("id") or "")
            # Mail.tm / Mail.gw normalize dots in local-parts; always use canonical returned address
            canonical_address = str(created_data.get("address") or address).lower()

            # Real verification step: authenticate and read /me
            token_resp = await self._request_with_backoff(
                client,
                "POST",
                "/token",
                json={"address": canonical_address, "password": password},
                headers={"Content-Type": "application/json"},
            )
            if token_resp.status_code != 200:
                raise ProvisioningError(
                    f"Mailbox created but token verification failed (HTTP {token_resp.status_code})"
                )

            token = token_resp.json().get("token")
            if not token:
                raise ProvisioningError("Mailbox verification failed: empty auth token")

            me_resp = await self._request_with_backoff(
                client,
                "GET",
                "/me",
                headers={"Authorization": f"Bearer {token}"},
            )
            if me_resp.status_code != 200:
                raise ProvisioningError(f"Mailbox /me verification failed (HTTP {me_resp.status_code})")

            me_data = me_resp.json()
            if me_data.get("address", "").lower() != canonical_address:
                raise ProvisioningError("Verified mailbox address mismatch")
            if me_data.get("isDisabled") or me_data.get("isDeleted"):
                raise ProvisioningError("Provisioned mailbox reported disabled/deleted")

            return ProvisionResult(
                email_address=canonical_address,
                provider_account_id=account_id or str(me_data.get("id") or ""),
                provider_token=token,
                verified=True,
                verification_note=f"Verified via {self.metadata.name} /token + /me",
            )

    async def _obtain_token(
        self,
        client: httpx.AsyncClient,
        email_address: str,
        password: str,
        cached_token: Optional[str] = None,
    ) -> str:
        if cached_token:
            check = await self._request_with_backoff(
                client,
                "GET",
                "/me",
                headers={"Authorization": f"Bearer {cached_token}"},
            )
            if check.status_code == 200:
                return cached_token

        resp = await self._request_with_backoff(
            client,
            "POST",
            "/token",
            json={"address": email_address, "password": password},
            headers={"Content-Type": "application/json"},
        )
        if resp.status_code != 200:
            raise ProvisioningError(f"Failed to authenticate mailbox {email_address} (HTTP {resp.status_code})")
        token = resp.json().get("token")
        if not token:
            raise ProvisioningError("Empty auth token returned by mail provider")
        return token

    async def list_messages(
        self,
        email_address: str,
        password: str,
        cached_token: Optional[str] = None,
    ) -> List[InboxMessage]:
        async with httpx.AsyncClient(timeout=15.0) as client:
            token = await self._obtain_token(client, email_address, password, cached_token)
            resp = await self._request_with_backoff(
                client,
                "GET",
                "/messages",
                headers={"Authorization": f"Bearer {token}"},
            )
            if resp.status_code != 200:
                raise ProvisioningError(f"Failed to load inbox (HTTP {resp.status_code})")
            members = resp.json().get("hydra:member", [])
            result: List[InboxMessage] = []
            for item in members:
                sender = item.get("from") or {}
                from_addr = sender.get("address") or sender.get("name") or "unknown"
                result.append(
                    InboxMessage(
                        id=str(item.get("id")),
                        from_address=from_addr,
                        subject=item.get("subject") or "(no subject)",
                        intro=item.get("intro") or "",
                        received_at=item.get("createdAt"),
                        seen=bool(item.get("seen")),
                    )
                )
            return result

    async def get_message(
        self,
        email_address: str,
        password: str,
        message_id: str,
        cached_token: Optional[str] = None,
    ) -> InboxMessage:
        async with httpx.AsyncClient(timeout=15.0) as client:
            token = await self._obtain_token(client, email_address, password, cached_token)
            resp = await self._request_with_backoff(
                client,
                "GET",
                f"/messages/{message_id}",
                headers={"Authorization": f"Bearer {token}"},
            )
            if resp.status_code != 200:
                raise ProvisioningError(f"Failed to read message (HTTP {resp.status_code})")
            item = resp.json()
            sender = item.get("from") or {}
            from_addr = sender.get("address") or sender.get("name") or "unknown"
            html_list = item.get("html") or []
            html_content = "\n".join(html_list) if isinstance(html_list, list) else str(html_list)
            return InboxMessage(
                id=str(item.get("id")),
                from_address=from_addr,
                subject=item.get("subject") or "(no subject)",
                intro=item.get("intro") or "",
                received_at=item.get("createdAt"),
                seen=bool(item.get("seen")),
                text=item.get("text") or "",
                html=html_content,
            )


MAIL_TM_METADATA = ProviderMetadata(
    id="mail_tm",
    name="Mail.tm (Free Zero-Config API)",
    category="free_public",
    description="Creates real, internet-routable mailboxes on Mail.tm's public domains with instant JWT login verification and live inbox viewing.",
    cost_summary="$0 — No domain, credit card, API key, or subscription required.",
    limitations="Receive-only (no outbound SMTP), shared public domains, disposable retention window, ~8 req/sec IP rate limit.",
    requires_config=False,
    supports_inbox_read=True,
    config_fields=[],
)

MAIL_GW_METADATA = ProviderMetadata(
    id="mail_gw",
    name="Mail.gw (Free Zero-Config Backup)",
    category="free_public",
    description="Free public REST email API compatible with Mail.tm. Useful as a secondary zero-cost domain pool.",
    cost_summary="$0 — No domain, credit card, API key, or subscription required.",
    limitations="Receive-only, shared public domains, temporary retention policies, rate-limited per IP.",
    requires_config=False,
    supports_inbox_read=True,
    config_fields=[],
)


def create_mail_tm_provider(_config: Optional[Dict[str, Any]] = None) -> HydraMailRestProvider:
    return HydraMailRestProvider("https://api.mail.tm", MAIL_TM_METADATA)


def create_mail_gw_provider(_config: Optional[Dict[str, Any]] = None) -> HydraMailRestProvider:
    return HydraMailRestProvider("https://api.mail.gw", MAIL_GW_METADATA)
