"""Phone number & email record CRUD, bulk TXT/CSV upload, search/filter, export, and inbox viewer."""

from __future__ import annotations

from typing import List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import Response
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import AdminUser, PhoneEmailRecord
from app.phone_utils import (
    ParsedPhoneEntry,
    ParseIssue,
    normalize_us_phone,
    parse_txt_content,
    parse_uploaded_file,
    validate_sms_url,
)
from app.providers.base import ProvisioningError
from app.providers.registry import build_provider
from app.schemas import (
    BulkPasteRequest,
    ImportIssue,
    ImportSummaryResponse,
    InboxListResponse,
    InboxMessageDetail,
    InboxMessageSummary,
    ManualNumberRequest,
    RecordListResponse,
    RecordListStats,
    RecordResponse,
    UpdateRecordRequest,
)
from app.security import get_current_admin, vault
from app.services.exporter import export_records_csv, export_records_xlsx


router = APIRouter(prefix="/api/records", tags=["records"])


def _to_record_response(rec: PhoneEmailRecord, include_password: bool = True) -> RecordResponse:
    password: Optional[str] = None
    if include_password and rec.encrypted_password:
        password = vault.decrypt(rec.encrypted_password)
    return RecordResponse(
        id=rec.id,
        phone_number=rec.phone_number,
        sms_inbox_url=rec.sms_inbox_url,
        email_address=rec.email_address,
        password=password,
        provider=rec.provider,
        status=rec.status,
        verified=rec.verified,
        verification_note=rec.verification_note,
        error_message=rec.error_message,
        verified_at=rec.verified_at,
        created_at=rec.created_at,
        updated_at=rec.updated_at,
    )


def _ingest_entries(
    db: Session,
    entries: List[ParsedPhoneEntry],
    issues: List[ParseIssue],
) -> ImportSummaryResponse:
    seen_in_batch = set()
    unique_entries: List[ParsedPhoneEntry] = []
    dup_in_file = 0

    for entry in entries:
        if entry.phone_number in seen_in_batch:
            dup_in_file += 1
            continue
        seen_in_batch.add(entry.phone_number)
        unique_entries.append(entry)

    existing_numbers = set()
    if unique_entries:
        candidate_numbers = [e.phone_number for e in unique_entries]
        # Query in chunks of 500 to stay well within SQLite variable limit
        for i in range(0, len(candidate_numbers), 500):
            chunk = candidate_numbers[i : i + 500]
            rows = db.scalars(
                select(PhoneEmailRecord.phone_number).where(PhoneEmailRecord.phone_number.in_(chunk))
            ).all()
            existing_numbers.update(rows)

    dup_in_db = 0
    added = 0
    to_insert: List[PhoneEmailRecord] = []
    for entry in unique_entries:
        if entry.phone_number in existing_numbers:
            dup_in_db += 1
            continue
        to_insert.append(
            PhoneEmailRecord(
                phone_number=entry.phone_number,
                sms_inbox_url=entry.sms_inbox_url,
                status="pending",
                verified=False,
            )
        )
        added += 1

    if to_insert:
        db.add_all(to_insert)
        db.commit()

    return ImportSummaryResponse(
        total_parsed=len(entries) + len(issues),
        added_count=added,
        duplicate_in_file_count=dup_in_file,
        duplicate_in_db_count=dup_in_db,
        invalid_count=len(issues),
        issues=[ImportIssue(line=i.line, raw=i.raw, reason=i.reason) for i in issues[:50]],
    )


def _filtered_query(search: Optional[str], status_filter: Optional[str], provider_filter: Optional[str]):
    stmt = select(PhoneEmailRecord)
    if status_filter and status_filter != "all":
        stmt = stmt.where(PhoneEmailRecord.status == status_filter)
    if provider_filter and provider_filter != "all":
        stmt = stmt.where(PhoneEmailRecord.provider == provider_filter)
    if search and search.strip():
        q = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                PhoneEmailRecord.phone_number.ilike(q),
                PhoneEmailRecord.email_address.ilike(q),
                PhoneEmailRecord.sms_inbox_url.ilike(q),
                PhoneEmailRecord.error_message.ilike(q),
            )
        )
    return stmt


@router.get("", response_model=RecordListResponse)
def list_records(
    search: Optional[str] = Query(default=None),
    status_filter: Optional[str] = Query(default="all", alias="status"),
    provider_filter: Optional[str] = Query(default="all", alias="provider"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=500),
    _admin: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    stmt = _filtered_query(search, status_filter, provider_filter)
    total_filtered = int(db.scalar(select(func.count()).select_from(stmt.subquery())) or 0)

    items = db.scalars(
        stmt.order_by(PhoneEmailRecord.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    counts_rows = db.execute(
        select(PhoneEmailRecord.status, func.count(PhoneEmailRecord.id)).group_by(PhoneEmailRecord.status)
    ).all()
    counts = {row[0]: int(row[1]) for row in counts_rows}
    stats = RecordListStats(
        total=sum(counts.values()),
        completed=counts.get("completed", 0),
        failed=counts.get("failed", 0),
        pending=counts.get("pending", 0),
        provisioning=counts.get("provisioning", 0),
    )

    return RecordListResponse(
        items=[_to_record_response(item) for item in items],
        total_filtered=total_filtered,
        page=page,
        page_size=page_size,
        stats=stats,
    )


@router.post("/manual", response_model=RecordResponse, status_code=status.HTTP_201_CREATED)
def add_manual_record(
    body: ManualNumberRequest,
    _admin: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    phone, phone_err = normalize_us_phone(body.phone_number)
    if phone_err or not phone:
        raise HTTPException(status_code=400, detail=phone_err or "Invalid USA phone number")

    sms_url, url_err = validate_sms_url(body.sms_inbox_url)
    if url_err:
        raise HTTPException(status_code=400, detail=url_err)

    existing = db.scalar(select(PhoneEmailRecord).where(PhoneEmailRecord.phone_number == phone))
    if existing:
        raise HTTPException(status_code=409, detail=f"Duplicate phone number: {phone} already exists")

    rec = PhoneEmailRecord(phone_number=phone, sms_inbox_url=sms_url, status="pending", verified=False)
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return _to_record_response(rec)


@router.post("/paste", response_model=ImportSummaryResponse)
def import_pasted_numbers(
    body: BulkPasteRequest,
    _admin: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    entries, issues = parse_txt_content(body.text)
    return _ingest_entries(db, entries, issues)


@router.post("/upload", response_model=ImportSummaryResponse)
async def upload_numbers_file(
    file: UploadFile = File(...),
    _admin: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    filename = file.filename or "upload.txt"
    if not filename.lower().endswith((".txt", ".csv")):
        raise HTTPException(status_code=400, detail="Only .txt and .csv files are supported")
    raw = await file.read()
    if len(raw) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File exceeds 10 MB limit")

    entries, issues = parse_uploaded_file(filename, raw)
    return _ingest_entries(db, entries, issues)


@router.patch("/{record_id}", response_model=RecordResponse)
def update_record(
    record_id: int,
    body: UpdateRecordRequest,
    _admin: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    rec = db.get(PhoneEmailRecord, record_id)
    if not rec:
        raise HTTPException(status_code=404, detail="Record not found")
    sms_url, url_err = validate_sms_url(body.sms_inbox_url)
    if url_err:
        raise HTTPException(status_code=400, detail=url_err)
    rec.sms_inbox_url = sms_url
    db.commit()
    db.refresh(rec)
    return _to_record_response(rec)


@router.delete("/{record_id}")
def delete_record(
    record_id: int,
    _admin: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    rec = db.get(PhoneEmailRecord, record_id)
    if not rec:
        raise HTTPException(status_code=404, detail="Record not found")
    db.delete(rec)
    db.commit()
    return {"ok": True}


@router.get("/export")
def export_records(
    format: str = Query(default="csv", pattern="^(csv|xlsx)$"),
    search: Optional[str] = Query(default=None),
    status_filter: Optional[str] = Query(default="all", alias="status"),
    provider_filter: Optional[str] = Query(default="all", alias="provider"),
    _admin: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    stmt = _filtered_query(search, status_filter, provider_filter).order_by(PhoneEmailRecord.id.asc())
    records = db.scalars(stmt).all()

    if format == "xlsx":
        payload = export_records_xlsx(records)
        return Response(
            content=payload,
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": 'attachment; filename="provisioned_accounts.xlsx"'},
        )

    payload = export_records_csv(records)
    return Response(
        content=payload,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="provisioned_accounts.csv"'},
    )


@router.get("/{record_id}/inbox", response_model=InboxListResponse)
async def list_record_inbox(
    record_id: int,
    _admin: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    rec = db.get(PhoneEmailRecord, record_id)
    if not rec:
        raise HTTPException(status_code=404, detail="Record not found")
    if not rec.email_address or not rec.encrypted_password or not rec.provider:
        raise HTTPException(status_code=400, detail="Record has no provisioned mailbox yet")

    password = vault.decrypt(rec.encrypted_password)
    cached_token = vault.decrypt(rec.encrypted_provider_token) if rec.encrypted_provider_token else None
    try:
        provider = build_provider(rec.provider, db=db)
        msgs = await provider.list_messages(rec.email_address, password, cached_token=cached_token)
    except (ProvisioningError, NotImplementedError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return InboxListResponse(
        email_address=rec.email_address,
        provider=rec.provider,
        messages=[
            InboxMessageSummary(
                id=m.id,
                from_address=m.from_address,
                subject=m.subject,
                intro=m.intro,
                received_at=m.received_at,
                seen=m.seen,
            )
            for m in msgs
        ],
    )


@router.get("/{record_id}/inbox/{message_id}", response_model=InboxMessageDetail)
async def get_record_inbox_message(
    record_id: int,
    message_id: str,
    _admin: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    rec = db.get(PhoneEmailRecord, record_id)
    if not rec or not rec.email_address or not rec.encrypted_password or not rec.provider:
        raise HTTPException(status_code=404, detail="Provisioned mailbox not found")

    password = vault.decrypt(rec.encrypted_password)
    cached_token = vault.decrypt(rec.encrypted_provider_token) if rec.encrypted_provider_token else None
    try:
        provider = build_provider(rec.provider, db=db)
        msg = await provider.get_message(rec.email_address, password, message_id, cached_token=cached_token)
    except (ProvisioningError, NotImplementedError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return InboxMessageDetail(
        id=msg.id,
        from_address=msg.from_address,
        subject=msg.subject,
        intro=msg.intro,
        received_at=msg.received_at,
        seen=msg.seen,
        text=msg.text,
        html=msg.html,
    )
