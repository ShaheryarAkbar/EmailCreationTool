"""Bulk email provisioning orchestrator and credential generator."""

from __future__ import annotations

import asyncio
import logging
import re
import secrets
from datetime import datetime, timezone
from typing import Callable, Dict, List, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import SessionLocal
from app.models import PhoneEmailRecord, ProvisioningJob
from app.providers.base import AddressConflictError, ProvisioningError
from app.providers.registry import build_provider
from app.security import generate_secure_password, vault


logger = logging.getLogger(__name__)

# Active asyncio tasks keyed by job_id
_ACTIVE_JOB_TASKS: Dict[int, asyncio.Task] = {}


def build_unique_local_part(phone_number: str, prefix: str = "us") -> str:
    """Create a clean, unique, non-PII-exposing local part derived from prefix + random token."""
    clean_prefix = re.sub(r"[^a-z0-9]", "", prefix.lower())[:10] or "us"
    # Use last 4 digits + 10 random hex/alnum chars to avoid collisions and full number exposure
    digits = re.sub(r"\D", "", phone_number)[-4:]
    alphabet = "abcdefghijklmnopqrstuvwxyz0123456789"
    rand_part = "".join(secrets.choice(alphabet) for _ in range(10))
    return f"{clean_prefix}{digits}{rand_part}"


async def provision_single_record(
    db: Session,
    record: PhoneEmailRecord,
    provider_id: str,
    prefix: str = "us",
    password_length: int = 18,
) -> PhoneEmailRecord:
    """Provision and verify one mailbox for the given phone record."""
    provider = build_provider(provider_id, db=db)

    record.status = "provisioning"
    record.error_message = None
    db.commit()

    last_error: Optional[str] = None
    for attempt in range(3):
        local_part = build_unique_local_part(record.phone_number, prefix=prefix)
        password = generate_secure_password(password_length)
        try:
            result = await provider.provision_and_verify(local_part, password)
            if not result.verified:
                raise ProvisioningError("Provider returned unverified result")

            record.email_address = result.email_address
            record.encrypted_password = vault.encrypt(password)
            record.provider = provider_id
            record.provider_account_id = result.provider_account_id
            record.encrypted_provider_token = (
                vault.encrypt(result.provider_token) if result.provider_token else None
            )
            record.status = "completed"
            record.verified = True
            record.verification_note = result.verification_note
            record.error_message = None
            record.verified_at = datetime.now(timezone.utc)
            db.commit()
            db.refresh(record)
            return record
        except AddressConflictError as exc:
            last_error = str(exc)
            logger.info("Address collision on attempt %d for record %d; retrying", attempt + 1, record.id)
            continue
        except Exception as exc:
            last_error = str(exc)
            logger.warning("Provisioning failed for record %d (%s): %s", record.id, provider_id, last_error)
            break

    record.status = "failed"
    record.verified = False
    record.error_message = (last_error or "Unknown provisioning error")[:1000]
    db.commit()
    db.refresh(record)
    return record


async def run_provisioning_job(
    job_id: int,
    record_ids: List[int],
    provider_id: str,
    prefix: str,
    password_length: int,
    delay_seconds: float,
    session_factory: Callable[[], Session] = SessionLocal,
) -> None:
    """Background worker executing bulk provisioning sequentially with rate-limit spacing."""
    with session_factory() as db:
        job = db.get(ProvisioningJob, job_id)
        if not job:
            return
        job.status = "running"
        db.commit()

    try:
        for idx, rec_id in enumerate(record_ids):
            with session_factory() as db:
                job = db.get(ProvisioningJob, job_id)
                if not job:
                    return
                if job.cancel_requested:
                    job.status = "cancelled"
                    job.finished_at = datetime.now(timezone.utc)
                    db.commit()
                    return

                record = db.get(PhoneEmailRecord, rec_id)
                if not record or record.status == "completed":
                    job.processed_count += 1
                    db.commit()
                    continue

                updated = await provision_single_record(
                    db=db,
                    record=record,
                    provider_id=provider_id,
                    prefix=prefix,
                    password_length=password_length,
                )
                job.processed_count += 1
                if updated.status == "completed":
                    job.succeeded_count += 1
                else:
                    job.failed_count += 1
                db.commit()

            if delay_seconds > 0 and idx < len(record_ids) - 1:
                await asyncio.sleep(delay_seconds)

        with session_factory() as db:
            job = db.get(ProvisioningJob, job_id)
            if job and job.status == "running":
                job.status = "completed"
                job.finished_at = datetime.now(timezone.utc)
                db.commit()
    except Exception as exc:
        logger.exception("Provisioning job %d crashed", job_id)
        with session_factory() as db:
            job = db.get(ProvisioningJob, job_id)
            if job:
                job.status = "failed"
                job.error_summary = str(exc)[:500]
                job.finished_at = datetime.now(timezone.utc)
                db.commit()
    finally:
        _ACTIVE_JOB_TASKS.pop(job_id, None)


def start_provisioning_job_task(
    db: Session,
    provider_id: str,
    record_ids: Optional[List[int]],
    include_failed: bool,
    prefix: str,
    password_length: int,
    delay_seconds: float,
    admin_id: Optional[int],
    session_factory: Callable[[], Session] = SessionLocal,
) -> ProvisioningJob:
    # Validate provider config before queueing job
    build_provider(provider_id, db=db)

    allowed_statuses = ["pending", "failed"] if include_failed else ["pending"]
    stmt = select(PhoneEmailRecord.id).where(PhoneEmailRecord.status.in_(allowed_statuses))
    if record_ids:
        stmt = select(PhoneEmailRecord.id).where(
            PhoneEmailRecord.id.in_(record_ids),
            PhoneEmailRecord.status != "completed",
        )
    target_ids = list(db.scalars(stmt.order_by(PhoneEmailRecord.id.asc())).all())
    if not target_ids:
        raise ProvisioningError("No eligible pending/failed records found to provision")

    job = ProvisioningJob(
        provider_id=provider_id,
        status="queued",
        total_count=len(target_ids),
        created_by=admin_id,
    )
    db.add(job)
    db.commit()
    db.refresh(job)

    task = asyncio.create_task(
        run_provisioning_job(
            job_id=job.id,
            record_ids=target_ids,
            provider_id=provider_id,
            prefix=prefix,
            password_length=password_length,
            delay_seconds=delay_seconds,
            session_factory=session_factory,
        )
    )
    _ACTIVE_JOB_TASKS[job.id] = task
    return job
