"""End-to-end API tests covering auth, 120-record bulk import, provisioning, encryption at rest, search, and exports."""

import csv
import io
import time

from openpyxl import load_workbook
from sqlalchemy import select

from app.models import PhoneEmailRecord
from app.providers.base import MailProvider, ProviderMetadata, ProvisionResult, ProvisioningError
from app.services import provisioning as provisioning_service


class _FakeProvider(MailProvider):
    metadata = ProviderMetadata(
        id="mail_tm",
        name="Fake Test Provider",
        category="test",
        description="Test",
        cost_summary="$0",
        limitations="None",
        requires_config=False,
        supports_inbox_read=False,
    )

    def __init__(self, fail_for_prefix: str = ""):
        self.fail_for_prefix = fail_for_prefix

    async def test_connection(self):
        return {"ok": True, "message": "ok"}

    async def provision_and_verify(self, local_part: str, password: str) -> ProvisionResult:
        if self.fail_for_prefix and self.fail_for_prefix in local_part:
            raise ProvisioningError("Simulated provider rejection")
        return ProvisionResult(
            email_address=f"{local_part}@verified.example.org",
            provider_account_id=local_part,
            provider_token="tok-123",
            verified=True,
            verification_note="Verified by test provider",
        )


def test_full_workflow_auth_120_records_provision_and_export(client, test_db_factory, monkeypatch):
    # 1. Protected routes require auth
    assert client.get("/api/records").status_code == 401

    status_res = client.get("/api/auth/status").json()
    assert status_res["setup_required"] is True
    assert status_res["authenticated"] is False

    # 2. First-run admin setup
    setup_res = client.post("/api/auth/setup", json={"username": "admin", "password": "VaultAdmin!2026"})
    assert setup_res.status_code == 200
    token = setup_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Duplicate setup rejected
    assert client.post("/api/auth/setup", json={"username": "admin2", "password": "VaultAdmin!2026"}).status_code == 409

    # 3. Upload CSV with 120 unique USA numbers + 2 duplicates + 1 invalid
    rows = ["phone,sms_inbox_url"]
    for i in range(120):
        rows.append(f"(415) 555-{1000 + i:04d},https://sms.example.com/{i}")
    rows.append("+14155551000,https://sms.example.com/dup1")
    rows.append("415-555-1001,https://sms.example.com/dup2")
    rows.append("99999,")
    csv_bytes = "\n".join(rows).encode("utf-8")

    upload_res = client.post(
        "/api/records/upload",
        headers=headers,
        files={"file": ("numbers.csv", csv_bytes, "text/csv")},
    )
    assert upload_res.status_code == 200
    summary = upload_res.json()
    assert summary["added_count"] == 120
    assert summary["duplicate_in_file_count"] == 2
    assert summary["invalid_count"] == 1

    # 4. Manual add & duplicate DB rejection
    manual_ok = client.post(
        "/api/records/manual",
        headers=headers,
        json={"phone_number": "212-555-0199", "sms_inbox_url": "https://sms.example.com/manual"},
    )
    assert manual_ok.status_code == 201
    manual_id = manual_ok.json()["id"]

    manual_dup = client.post(
        "/api/records/manual",
        headers=headers,
        json={"phone_number": "(212) 555-0199"},
    )
    assert manual_dup.status_code == 409

    # 5. Provision one record successfully and check password encrypted at rest
    monkeypatch.setattr(provisioning_service, "build_provider", lambda pid, db=None: _FakeProvider())
    prov_one = client.post(f"/api/provision/record/{manual_id}?provider_id=mail_tm", headers=headers)
    assert prov_one.status_code == 200
    prov_data = prov_one.json()
    assert prov_data["status"] == "completed"
    assert prov_data["verified"] is True
    assert prov_data["email_address"].endswith("@verified.example.org")
    plaintext_pw = prov_data["password"]
    assert len(plaintext_pw) >= 18

    with test_db_factory() as db:
        db_row = db.scalar(select(PhoneEmailRecord).where(PhoneEmailRecord.id == manual_id))
        assert db_row is not None
        assert db_row.encrypted_password is not None
        assert db_row.encrypted_password != plaintext_pw
        assert plaintext_pw not in db_row.encrypted_password

    # 6. Simulate failure on a single record
    monkeypatch.setattr(provisioning_service, "build_provider", lambda pid, db=None: _FakeProvider(fail_for_prefix="us"))
    first_pending = client.get("/api/records?status=pending&page_size=1", headers=headers).json()["items"][0]
    fail_res = client.post(f"/api/provision/record/{first_pending['id']}?provider_id=mail_tm", headers=headers)
    assert fail_res.status_code == 200
    assert fail_res.json()["status"] == "failed"
    assert "Simulated provider rejection" in fail_res.json()["error_message"]

    # 7. Bulk provision remaining pending records
    monkeypatch.setattr(provisioning_service, "build_provider", lambda pid, db=None: _FakeProvider())
    # Patch SessionLocal used inside provisioning.py service too
    monkeypatch.setattr(provisioning_service, "SessionLocal", test_db_factory)
    bulk_res = client.post(
        "/api/provision/start",
        headers=headers,
        json={
            "provider_id": "mail_tm",
            "include_failed": True,
            "prefix": "us",
            "password_length": 18,
            "delay_seconds": 0.0,
        },
    )
    assert bulk_res.status_code == 200
    job_id = bulk_res.json()["id"]

    # Wait briefly for async background task to finish 120 local mocked records
    for _ in range(50):
        job_state = client.get(f"/api/provision/jobs/{job_id}", headers=headers).json()
        if job_state["status"] in ("completed", "failed", "cancelled"):
            break
        time.sleep(0.05)

    assert job_state["status"] == "completed"
    assert job_state["succeeded_count"] == 120

    # 8. Verify stats, search, filter, and CSV/XLSX exports
    list_all = client.get("/api/records?page_size=150", headers=headers).json()
    assert list_all["stats"]["total"] == 121
    assert list_all["stats"]["completed"] == 121
    assert list_all["stats"]["failed"] == 0

    search_res = client.get("/api/records?search=2125550199", headers=headers).json()
    assert search_res["total_filtered"] == 1

    csv_export = client.get("/api/records/export?format=csv", headers=headers)
    assert csv_export.status_code == 200
    csv_rows = list(csv.reader(io.StringIO(csv_export.content.decode("utf-8-sig"))))
    assert len(csv_rows) == 122  # header + 121 rows

    xlsx_export = client.get("/api/records/export?format=xlsx", headers=headers)
    assert xlsx_export.status_code == 200
    wb = load_workbook(io.BytesIO(xlsx_export.content))
    ws = wb.active
    assert ws.max_row == 122
