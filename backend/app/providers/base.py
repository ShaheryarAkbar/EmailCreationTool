"""Email provider abstractions and shared types."""

from __future__ import annotations

import email
from email.header import decode_header
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
import imaplib
from typing import Any, Dict, List, Optional


class ProvisioningError(Exception):
    """Base error during mailbox provisioning or verification."""


class AddressConflictError(ProvisioningError):
    """Raised when the generated email address already exists on the provider."""


class RateLimitError(ProvisioningError):
    """Raised when the provider rate-limits provisioning requests."""


@dataclass
class ProvisionResult:
    email_address: str
    provider_account_id: Optional[str] = None
    provider_token: Optional[str] = None
    verified: bool = False
    verification_note: str = ""


@dataclass
class InboxMessage:
    id: str
    from_address: str
    subject: str
    intro: str = ""
    received_at: Optional[str] = None
    seen: bool = False
    text: str = ""
    html: str = ""


@dataclass
class ProviderMetadata:
    id: str
    name: str
    category: str
    description: str
    cost_summary: str
    limitations: str
    requires_config: bool
    supports_inbox_read: bool
    config_fields: List[Dict[str, Any]] = field(default_factory=list)


class MailProvider(ABC):
    metadata: ProviderMetadata

    @abstractmethod
    async def test_connection(self) -> Dict[str, Any]:
        """Verify provider reachability and configuration."""

    @abstractmethod
    async def provision_and_verify(self, local_part: str, password: str) -> ProvisionResult:
        """Create a real mailbox and verify that authentication/provisioning succeeded."""

    async def list_messages(
        self,
        email_address: str,
        password: str,
        cached_token: Optional[str] = None,
    ) -> List[InboxMessage]:
        raise NotImplementedError("Inbox listing is not supported for this provider configuration")

    async def get_message(
        self,
        email_address: str,
        password: str,
        message_id: str,
        cached_token: Optional[str] = None,
    ) -> InboxMessage:
        raise NotImplementedError("Inbox reading is not supported for this provider configuration")


def _decode_mime_header(value: Optional[str]) -> str:
    if not value:
        return ""
    parts = decode_header(value)
    decoded: List[str] = []
    for chunk, charset in parts:
        if isinstance(chunk, bytes):
            decoded.append(chunk.decode(charset or "utf-8", errors="replace"))
        else:
            decoded.append(chunk)
    return "".join(decoded)


def verify_imap_login(host: str, port: int, use_ssl: bool, username: str, password: str, timeout: float = 12.0) -> str:
    """Authenticate against IMAP server to verify a newly provisioned mailbox works."""
    client = None
    try:
        if use_ssl:
            client = imaplib.IMAP4_SSL(host, port, timeout=timeout)
        else:
            client = imaplib.IMAP4(host, port, timeout=timeout)
            client.starttls()
        typ, _ = client.login(username, password)
        if typ != "OK":
            raise ProvisioningError(f"IMAP login rejected for {username}")
        client.select("INBOX", readonly=True)
        return f"Verified via IMAP login ({host}:{port})"
    except imaplib.IMAP4.error as exc:
        raise ProvisioningError(f"IMAP authentication failed: {exc}") from exc
    except OSError as exc:
        raise ProvisioningError(f"IMAP connection failed ({host}:{port}): {exc}") from exc
    finally:
        if client is not None:
            try:
                client.logout()
            except Exception:
                pass


def fetch_imap_messages(
    host: str,
    port: int,
    use_ssl: bool,
    username: str,
    password: str,
    limit: int = 25,
) -> List[InboxMessage]:
    client = None
    messages: List[InboxMessage] = []
    try:
        client = imaplib.IMAP4_SSL(host, port, timeout=15) if use_ssl else imaplib.IMAP4(host, port, timeout=15)
        if not use_ssl:
            client.starttls()
        client.login(username, password)
        client.select("INBOX", readonly=True)
        typ, data = client.search(None, "ALL")
        if typ != "OK" or not data or not data[0]:
            return []
        ids = data[0].split()[-limit:][::-1]
        for msg_uid in ids:
            typ, msg_data = client.fetch(msg_uid, "(RFC822.HEADER FLAGS)")
            if typ != "OK" or not msg_data:
                continue
            raw_hdr = b""
            for item in msg_data:
                if isinstance(item, tuple):
                    raw_hdr = item[1]
                    break
            parsed = email.message_from_bytes(raw_hdr)
            messages.append(
                InboxMessage(
                    id=msg_uid.decode("ascii", errors="ignore"),
                    from_address=_decode_mime_header(parsed.get("From")),
                    subject=_decode_mime_header(parsed.get("Subject")) or "(no subject)",
                    received_at=parsed.get("Date"),
                    intro="",
                    seen=False,
                )
            )
        return messages
    finally:
        if client is not None:
            try:
                client.logout()
            except Exception:
                pass


def fetch_imap_message_detail(
    host: str,
    port: int,
    use_ssl: bool,
    username: str,
    password: str,
    message_id: str,
) -> InboxMessage:
    client = None
    try:
        client = imaplib.IMAP4_SSL(host, port, timeout=15) if use_ssl else imaplib.IMAP4(host, port, timeout=15)
        if not use_ssl:
            client.starttls()
        client.login(username, password)
        client.select("INBOX", readonly=True)
        typ, msg_data = client.fetch(message_id.encode("ascii"), "(RFC822)")
        if typ != "OK" or not msg_data:
            raise ProvisioningError("Message not found")
        raw_msg = b""
        for item in msg_data:
            if isinstance(item, tuple):
                raw_msg = item[1]
                break
        parsed = email.message_from_bytes(raw_msg)
        text_body = ""
        html_body = ""
        if parsed.is_multipart():
            for part in parsed.walk():
                ctype = part.get_content_type()
                disp = str(part.get("Content-Disposition") or "")
                if "attachment" in disp:
                    continue
                payload = part.get_payload(decode=True)
                if not payload:
                    continue
                charset = part.get_content_charset() or "utf-8"
                decoded = payload.decode(charset, errors="replace")
                if ctype == "text/plain" and not text_body:
                    text_body = decoded
                elif ctype == "text/html" and not html_body:
                    html_body = decoded
        else:
            payload = parsed.get_payload(decode=True) or b""
            charset = parsed.get_content_charset() or "utf-8"
            decoded = payload.decode(charset, errors="replace")
            if parsed.get_content_type() == "text/html":
                html_body = decoded
            else:
                text_body = decoded

        return InboxMessage(
            id=message_id,
            from_address=_decode_mime_header(parsed.get("From")),
            subject=_decode_mime_header(parsed.get("Subject")) or "(no subject)",
            received_at=parsed.get("Date"),
            intro=text_body[:140],
            seen=True,
            text=text_body,
            html=html_body,
        )
    finally:
        if client is not None:
            try:
                client.logout()
            except Exception:
                pass
