"""Pydantic schemas for API requests and responses."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


class AuthStatusResponse(BaseModel):
    setup_required: bool
    authenticated: bool
    username: Optional[str] = None


class AuthSetupRequest(BaseModel):
    username: str = Field(min_length=3, max_length=64)
    password: str = Field(min_length=8, max_length=128)


class AuthLoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=128)


class AuthTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    username: str
    expires_in_minutes: int


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class ManualNumberRequest(BaseModel):
    phone_number: str = Field(min_length=7, max_length=32)
    sms_inbox_url: Optional[str] = Field(default=None, max_length=512)


class BulkPasteRequest(BaseModel):
    text: str = Field(min_length=1)


class UpdateRecordRequest(BaseModel):
    sms_inbox_url: Optional[str] = Field(default=None, max_length=512)


class ImportIssue(BaseModel):
    line: int
    raw: str
    reason: str


class ImportSummaryResponse(BaseModel):
    total_parsed: int
    added_count: int
    duplicate_in_file_count: int
    duplicate_in_db_count: int
    invalid_count: int
    issues: List[ImportIssue] = []


class RecordResponse(BaseModel):
    id: int
    phone_number: str
    sms_inbox_url: Optional[str] = None
    email_address: Optional[str] = None
    password: Optional[str] = None
    provider: Optional[str] = None
    status: str
    verified: bool
    verification_note: Optional[str] = None
    error_message: Optional[str] = None
    verified_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime


class RecordListStats(BaseModel):
    total: int
    completed: int
    failed: int
    pending: int
    provisioning: int


class RecordListResponse(BaseModel):
    items: List[RecordResponse]
    total_filtered: int
    page: int
    page_size: int
    stats: RecordListStats


class ProviderDescriptor(BaseModel):
    id: str
    name: str
    category: str
    description: str
    cost_summary: str
    limitations: str
    requires_config: bool
    supports_inbox_read: bool
    config_fields: List[Dict[str, Any]]
    configured: bool
    safe_config: Dict[str, Any] = {}


class SaveProviderConfigRequest(BaseModel):
    config: Dict[str, Any]


class ProviderTestResponse(BaseModel):
    ok: bool
    message: str
    details: Dict[str, Any] = {}


class StartProvisionRequest(BaseModel):
    provider_id: str = "mail_tm"
    record_ids: Optional[List[int]] = None
    include_failed: bool = False
    prefix: str = Field(default="us", min_length=1, max_length=12)
    password_length: int = Field(default=18, ge=12, le=64)
    delay_seconds: float = Field(default=0.35, ge=0.0, le=10.0)


class ProvisionJobResponse(BaseModel):
    id: int
    provider_id: str
    status: str
    total_count: int
    processed_count: int
    succeeded_count: int
    failed_count: int
    cancel_requested: bool
    error_summary: Optional[str] = None
    created_at: datetime
    finished_at: Optional[datetime] = None


class InboxMessageSummary(BaseModel):
    id: str
    from_address: str
    subject: str
    intro: str = ""
    received_at: Optional[str] = None
    seen: bool = False


class InboxMessageDetail(InboxMessageSummary):
    text: str = ""
    html: str = ""


class InboxListResponse(BaseModel):
    email_address: str
    provider: str
    messages: List[InboxMessageSummary]
