"""Unit tests for encryption, password hashing, JWT tokens, and log redaction."""

import logging

from cryptography.fernet import Fernet
import pytest

from app.security import (
    CipherVault,
    SecretRedactingFilter,
    create_access_token,
    decode_access_token,
    generate_secure_password,
    hash_password,
    verify_password,
)


def test_fernet_vault_round_trip_and_wrong_key():
    key1 = Fernet.generate_key().decode("ascii")
    key2 = Fernet.generate_key().decode("ascii")
    v1 = CipherVault(key1)
    v2 = CipherVault(key2)

    secret = "Super$ecretPassw0rd!99"
    ct = v1.encrypt(secret)
    assert secret not in ct
    assert v1.decrypt(ct) == secret

    with pytest.raises(ValueError):
        v2.decrypt(ct)


def test_pbkdf2_password_hashing():
    hashed = hash_password("AdminVault#2026")
    assert "AdminVault#2026" not in hashed
    assert verify_password("AdminVault#2026", hashed) is True
    assert verify_password("WrongPassword", hashed) is False


def test_generate_secure_password_diversity():
    seen = set()
    for _ in range(50):
        pw = generate_secure_password(18)
        assert len(pw) == 18
        assert any(c.islower() for c in pw)
        assert any(c.isupper() for c in pw)
        assert any(c.isdigit() for c in pw)
        assert any(c in "!@#$%^&*-_=+" for c in pw)
        seen.add(pw)
    assert len(seen) == 50


def test_jwt_round_trip():
    token = create_access_token(1, "admin")
    payload = decode_access_token(token)
    assert payload["sub"] == "1"
    assert payload["username"] == "admin"


def test_secret_redacting_filter():
    redactor = SecretRedactingFilter()
    record = logging.LogRecord(
        name="test",
        level=logging.INFO,
        pathname=__file__,
        lineno=1,
        msg='Creating account with password=MySecret123! and Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.abc.xyz and {"api_key": "secret-key-99"}',
        args=(),
        exc_info=None,
    )
    redactor.filter(record)
    assert "MySecret123!" not in record.msg
    assert "eyJhbGciOiJIUzI1NiJ9" not in record.msg
    assert "secret-key-99" not in record.msg
    assert "[REDACTED]" in record.msg
