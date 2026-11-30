"""USA phone number normalization, validation, and TXT/CSV bulk parsing."""

from __future__ import annotations

import csv
import io
import re
from dataclasses import dataclass
from typing import List, Optional, Tuple
from urllib.parse import urlparse


# NANP (USA/Canada +1): 10 digits where area code (NPA) and central office (NXX) start with 2-9
_US_NANP_RE = re.compile(r"^[2-9]\d{2}[2-9]\d{6}$")

_PHONE_HEADERS = {"phone", "number", "phone_number", "phonenumber", "usa_number", "us_number", "mobile", "tel"}
_URL_HEADERS = {"sms_inbox_url", "sms_url", "inbox_url", "url", "sms", "inbox", "sms_link"}


@dataclass
class ParsedPhoneEntry:
    line: int
    phone_number: str
    sms_inbox_url: Optional[str]


@dataclass
class ParseIssue:
    line: int
    raw: str
    reason: str


def normalize_us_phone(raw: str) -> Tuple[Optional[str], Optional[str]]:
    """Normalize a USA phone number to E.164 (+1XXXXXXXXXX).

    Returns (normalized_number, error_reason).
    """
    if not raw or not raw.strip():
        return None, "Empty phone number"

    cleaned = raw.strip()
    digits = re.sub(r"\D", "", cleaned)

    if len(digits) == 11 and digits.startswith("1"):
        national = digits[1:]
    elif len(digits) == 10:
        national = digits
    else:
        return None, f"Expected 10-digit USA number (got {len(digits)} digits)"

    if not _US_NANP_RE.match(national):
        return None, "Invalid USA NANP area code or exchange (digits 1 and 4 must be 2-9)"

    return f"+1{national}", None


def validate_sms_url(raw_url: Optional[str]) -> Tuple[Optional[str], Optional[str]]:
    """Validate optional SMS inbox URL (http/https only)."""
    if raw_url is None:
        return None, None
    trimmed = raw_url.strip()
    if not trimmed:
        return None, None
    parsed = urlparse(trimmed)
    if parsed.scheme.lower() not in {"http", "https"} or not parsed.netloc:
        return None, "SMS inbox URL must be a valid http:// or https:// URL"
    return trimmed, None


def _split_txt_line(line: str) -> Tuple[str, Optional[str]]:
    """Split a TXT line supporting comma, tab, pipe, or semicolon separators."""
    for sep in ("\t", "|", ";", ","):
        if sep in line:
            parts = [p.strip() for p in line.split(sep, 1)]
            return parts[0], parts[1] if len(parts) > 1 and parts[1] else None
    # Also support whitespace-separated `number url` if second token looks like http(s)://
    parts = line.split()
    if len(parts) >= 2 and parts[-1].lower().startswith(("http://", "https://")):
        return " ".join(parts[:-1]), parts[-1]
    return line.strip(), None


def parse_txt_content(content: str) -> Tuple[List[ParsedPhoneEntry], List[ParseIssue]]:
    entries: List[ParsedPhoneEntry] = []
    issues: List[ParseIssue] = []

    for idx, raw_line in enumerate(content.splitlines(), start=1):
        stripped = raw_line.strip()
        if not stripped or stripped.startswith("#"):
            continue

        raw_phone, raw_url = _split_txt_line(stripped)
        if idx == 1 and raw_phone.lower().strip('"\' ') in _PHONE_HEADERS:
            continue

        phone, phone_err = normalize_us_phone(raw_phone)
        if phone_err or not phone:
            issues.append(ParseIssue(line=idx, raw=stripped[:120], reason=phone_err or "Invalid number"))
            continue

        url, url_err = validate_sms_url(raw_url)
        if url_err:
            issues.append(ParseIssue(line=idx, raw=stripped[:120], reason=url_err))
            continue

        entries.append(ParsedPhoneEntry(line=idx, phone_number=phone, sms_inbox_url=url))

    return entries, issues


def parse_csv_content(content: str) -> Tuple[List[ParsedPhoneEntry], List[ParseIssue]]:
    entries: List[ParsedPhoneEntry] = []
    issues: List[ParseIssue] = []

    cleaned = content.lstrip("\ufeff")
    reader = csv.reader(io.StringIO(cleaned))
    rows = list(reader)
    if not rows:
        return entries, issues

    first_row = [c.strip().lower() for c in rows[0]]
    has_header = any(col in _PHONE_HEADERS or col in _URL_HEADERS for col in first_row)

    phone_idx = 0
    url_idx: Optional[int] = 1 if len(rows[0]) > 1 else None
    start_row = 0

    if has_header:
        start_row = 1
        phone_idx = next((i for i, c in enumerate(first_row) if c in _PHONE_HEADERS), 0)
        url_idx = next((i for i, c in enumerate(first_row) if c in _URL_HEADERS), None)

    for row_num, row in enumerate(rows[start_row:], start=start_row + 1):
        if not row or all(not cell.strip() for cell in row):
            continue
        raw_phone = row[phone_idx].strip() if phone_idx < len(row) else ""
        raw_url = row[url_idx].strip() if (url_idx is not None and url_idx < len(row)) else None

        phone, phone_err = normalize_us_phone(raw_phone)
        if phone_err or not phone:
            issues.append(ParseIssue(line=row_num, raw=",".join(row)[:120], reason=phone_err or "Invalid number"))
            continue

        url, url_err = validate_sms_url(raw_url)
        if url_err:
            issues.append(ParseIssue(line=row_num, raw=",".join(row)[:120], reason=url_err))
            continue

        entries.append(ParsedPhoneEntry(line=row_num, phone_number=phone, sms_inbox_url=url))

    return entries, issues


def parse_uploaded_file(filename: str, raw_bytes: bytes) -> Tuple[List[ParsedPhoneEntry], List[ParseIssue]]:
    try:
        text = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw_bytes.decode("latin-1")

    lower_name = (filename or "").lower()
    if lower_name.endswith(".csv"):
        return parse_csv_content(text)
    if lower_name.endswith(".txt"):
        return parse_txt_content(text)

    # Fallback: detect CSV vs TXT
    first_non_empty = next((ln.strip() for ln in text.splitlines() if ln.strip()), "")
    if "," in first_non_empty:
        return parse_csv_content(text)
    return parse_txt_content(text)
