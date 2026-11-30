"""Bulk and single-record mailbox provisioning endpoints."""

from __future__ import annotations

from typing import List

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import SessionLocal, get_db
from app.models import AdminUser, PhoneEmailRecord, ProvisioningJob
from app.providers.base import ProvisioningError
from app.routers.records import _to_record_response
from app.schemas import ProvisionJobResponse, RecordResponse, StartProvisionRequest
from app.security import get_current_admin
from app.services.provisioning import provision_single_record, start_provisioning_job_task


router = APIRouter(prefix="/api/provision", tags=["provisioning"])


@router.post("/start", response_model=ProvisionJobResponse)
async def start_bulk_provision(
    body: StartProvisionRequest,
    current_admin: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    try:
        job = start_provisioning_job_task(
            db=db,
            provider_id=body.provider_id,
            record_ids=body.record_ids,
            include_failed=body.include_failed,
            prefix=body.prefix,
            password_length=body.password_length,
            delay_seconds=body.delay_seconds,
            admin_id=current_admin.id,
            session_factory=SessionLocal,
        )
        return job
    except ProvisioningError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/record/{record_id}", response_model=RecordResponse)
async def provision_one(
    record_id: int,
    provider_id: str = Query(default="mail_tm"),
    prefix: str = Query(default="us", min_length=1, max_length=12),
    password_length: int = Query(default=18, ge=12, le=64),
    _admin: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    rec = db.get(PhoneEmailRecord, record_id)
    if not rec:
        raise HTTPException(status_code=404, detail="Record not found")
    if rec.status == "completed":
        raise HTTPException(status_code=409, detail="Record already has a verified mailbox")
    try:
        updated = await provision_single_record(
            db=db,
            record=rec,
            provider_id=provider_id,
            prefix=prefix,
            password_length=password_length,
        )
        return _to_record_response(updated)
    except ProvisioningError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/jobs", response_model=List[ProvisionJobResponse])
def list_jobs(
    _admin: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    return list(db.scalars(select(ProvisioningJob).order_by(ProvisioningJob.id.desc()).limit(15)).all())


@router.get("/jobs/{job_id}", response_model=ProvisionJobResponse)
def get_job(
    job_id: int,
    _admin: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    job = db.get(ProvisioningJob, job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Provisioning job not found")
    return job


@router.post("/jobs/{job_id}/cancel", response_model=ProvisionJobResponse)
def cancel_job(
    job_id: int,
    _admin: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    job = db.get(ProvisioningJob, job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Provisioning job not found")
    job.cancel_requested = True
    db.commit()
    db.refresh(job)
    return job
