"""Unit tests for USA phone normalization, TXT/CSV parsing, SMS URLs, and 100+ record imports."""

from app.phone_utils import (
    normalize_us_phone,
    parse_csv_content,
    parse_txt_content,
    validate_sms_url,
)


def test_normalize_us_phone_formats():
    assert normalize_us_phone("4155550101") == ("+14155550101", None)
    assert normalize_us_phone("(415) 555-0101") == ("+14155550101", None)
    assert normalize_us_phone("1-415-555-0101") == ("+14155550101", None)
    assert normalize_us_phone("+1 (415) 555-0101") == ("+14155550101", None)


def test_normalize_us_phone_rejects_invalid():
    assert normalize_us_phone("12345")[0] is None
    assert normalize_us_phone("0155550101")[0] is None  # area code cannot start with 0
    assert normalize_us_phone("4151550101")[0] is None  # exchange cannot start with 1
    assert normalize_us_phone("+442079460958")[0] is None


def test_validate_sms_url():
    assert validate_sms_url("https://sms.example.com/inbox/1") == ("https://sms.example.com/inbox/1", None)
    assert validate_sms_url("  ")[0] is None
    assert validate_sms_url("javascript:alert(1)")[1] is not None


def test_parse_txt_and_csv_120_records():
    txt_lines = ["# comment line"]
    for i in range(120):
        num = f"(415) 555-{1000 + i:04d}"
        url = f"https://sms.local/inbox/{i}" if i % 2 == 0 else ""
        txt_lines.append(f"{num},{url}" if url else num)
    txt_lines.append("invalid-phone")
    entries, issues = parse_txt_content("\n".join(txt_lines))
    assert len(entries) == 120
    assert entries[0].phone_number == "+14155551000"
    assert entries[0].sms_inbox_url == "https://sms.local/inbox/0"
    assert entries[1].sms_inbox_url is None
    assert len(issues) == 1

    csv_lines = ["phone,sms_inbox_url"]
    for i in range(105):
        csv_lines.append(f"+1212555{1000 + i:04d},https://sms.local/c/{i}")
    csv_entries, csv_issues = parse_csv_content("\n".join(csv_lines))
    assert len(csv_entries) == 105
    assert len(csv_issues) == 0
