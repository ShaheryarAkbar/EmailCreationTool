"""Tests for email provider adapters and provisioning verification."""

import httpx
import pytest

from app.providers.base import AddressConflictError, ProvisioningError
from app.providers.mail_tm import MAIL_TM_METADATA, HydraMailRestProvider
from app.providers.mailcow import MailcowProvider
from app.providers.stalwart import StalwartProvider


@pytest.mark.asyncio
async def test_mail_tm_provision_and_verify_success(monkeypatch):
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/domains":
            return httpx.Response(
                200,
                json={"hydra:member": [{"domain": "examplemail.tm", "isActive": True, "isPrivate": False}]},
            )
        if request.url.path == "/accounts" and request.method == "POST":
            return httpx.Response(201, json={"id": "acc_123", "address": "us0101.abc@examplemail.tm"})
        if request.url.path == "/token" and request.method == "POST":
            return httpx.Response(200, json={"token": "jwt-token-xyz"})
        if request.url.path == "/me" and request.method == "GET":
            assert request.headers.get("Authorization") == "Bearer jwt-token-xyz"
            return httpx.Response(
                200,
                json={"id": "acc_123", "address": "us0101.abc@examplemail.tm", "isDisabled": False, "isDeleted": False},
            )
        return httpx.Response(404)

    transport = httpx.MockTransport(handler)
    orig_client = httpx.AsyncClient

    def mock_async_client(*args, **kwargs):
        kwargs["transport"] = transport
        return orig_client(*args, **kwargs)

    monkeypatch.setattr(httpx, "AsyncClient", mock_async_client)

    provider = HydraMailRestProvider("https://api.mail.tm", MAIL_TM_METADATA)
    res = await provider.provision_and_verify("us0101.abc", "Str0ngPass!234")
    assert res.verified is True
    assert res.email_address == "us0101.abc@examplemail.tm"
    assert res.provider_token == "jwt-token-xyz"


@pytest.mark.asyncio
async def test_mail_tm_conflict_and_verification_failure(monkeypatch):
    mode = {"conflict": True}

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/domains":
            return httpx.Response(
                200,
                json={"hydra:member": [{"domain": "examplemail.tm", "isActive": True, "isPrivate": False}]},
            )
        if request.url.path == "/accounts":
            if mode["conflict"]:
                return httpx.Response(422, json={"detail": "address already used"})
            return httpx.Response(201, json={"id": "acc_999", "address": "u@examplemail.tm"})
        if request.url.path == "/token":
            return httpx.Response(401, json={"message": "Invalid credentials"})
        return httpx.Response(404)

    transport = httpx.MockTransport(handler)
    orig_client = httpx.AsyncClient
    monkeypatch.setattr(httpx, "AsyncClient", lambda *a, **kw: orig_client(*a, **{**kw, "transport": transport}))

    provider = HydraMailRestProvider("https://api.mail.tm", MAIL_TM_METADATA)
    with pytest.raises(AddressConflictError):
        await provider.provision_and_verify("u", "Pass!12345678")

    mode["conflict"] = False
    with pytest.raises(ProvisioningError, match="token verification failed"):
        await provider.provision_and_verify("u", "Pass!12345678")


@pytest.mark.asyncio
async def test_stalwart_and_mailcow_provision(monkeypatch):
    def stalwart_handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/api/principal" and request.method == "POST":
            return httpx.Response(201, json={"id": 1})
        if request.url.path == "/.well-known/jmap":
            return httpx.Response(200, json={"apiUrl": "https://mail.test.local/jmap"})
        return httpx.Response(404)

    orig_client = httpx.AsyncClient
    st_transport = httpx.MockTransport(stalwart_handler)
    monkeypatch.setattr(httpx, "AsyncClient", lambda *a, **kw: orig_client(*a, **{**kw, "transport": st_transport}))

    stalwart = StalwartProvider(
        {
            "base_url": "https://mail.test.local",
            "domain": "test.local",
            "admin_username": "admin",
            "admin_secret": "secret",
        }
    )
    st_res = await stalwart.provision_and_verify("us1234.abcd", "Pass!12345678")
    assert st_res.verified is True
    assert st_res.email_address == "us1234.abcd@test.local"

    def mailcow_handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/api/v1/add/mailbox":
            return httpx.Response(200, json=[{"type": "success", "msg": ["mailbox_added"]}])
        if request.url.path.startswith("/api/v1/get/mailbox/"):
            return httpx.Response(200, json={"username": "us1234.abcd@test.local"})
        return httpx.Response(404)

    mc_transport = httpx.MockTransport(mailcow_handler)
    monkeypatch.setattr(httpx, "AsyncClient", lambda *a, **kw: orig_client(*a, **{**kw, "transport": mc_transport}))

    mailcow = MailcowProvider(
        {
            "base_url": "https://mc.test.local",
            "domain": "test.local",
            "api_key": "mc-api-key",
        }
    )
    mc_res = await mailcow.provision_and_verify("us1234.abcd", "Pass!12345678")
    assert mc_res.verified is True
    assert mc_res.email_address == "us1234.abcd@test.local"
