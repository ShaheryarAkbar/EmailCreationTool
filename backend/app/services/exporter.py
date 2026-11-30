"""CSV and Excel (.xlsx) credential export utilities."""

from __future__ import annotations

import csv
import io
from typing import Iterable, List

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill

from app.models import PhoneEmailRecord
from app.security import vault


EXPORT_HEADERS = [
    "Phone Number",
    "Email Address",
    "Password",
    "Status",
    "Verified",
    "Provider",
    "SMS Inbox URL",
    "Verification Note",
    "Error Message",
    "Verified At (UTC)",
]


def _record_row(rec: PhoneEmailRecord) -> List[str]:
    decrypted_pw = vault.decrypt(rec.encrypted_password) if rec.encrypted_password else ""
    return [
        rec.phone_number,
        rec.email_address or "",
        decrypted_pw,
        rec.status,
        "Yes" if rec.verified else "No",
        rec.provider or "",
        rec.sms_inbox_url or "",
        rec.verification_note or "",
        rec.error_message or "",
        rec.verified_at.isoformat() if rec.verified_at else "",
    ]


def export_records_csv(records: Iterable[PhoneEmailRecord]) -> bytes:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(EXPORT_HEADERS)
    for rec in records:
        writer.writerow(_record_row(rec))
    return buf.getvalue().encode("utf-8-sig")


def export_records_xlsx(records: Iterable[PhoneEmailRecord]) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = "Provisioned Accounts"

    ws.append(EXPORT_HEADERS)
    header_fill = PatternFill(start_color="1E293B", end_color="1E293B", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True)
    for cell in ws[1]:
        cell.fill = header_fill
        cell.font = header_font

    for rec in records:
        ws.append(_record_row(rec))

    ws.freeze_panes = "A2"
    for column in ws.columns:
        col_letter = column[0].column_letter
        max_len = max((len(str(c.value or "")) for c in column), default=12)
        ws.column_dimensions[col_letter].width = min(max(max_len + 3, 14), 48)

    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()
