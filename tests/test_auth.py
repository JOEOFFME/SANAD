from types import SimpleNamespace

from app.services.auth import (
    create_access_token,
    decode_access_token,
    hash_password,
    password_hash,
)


def test_password_hash_round_trip():
    encoded = hash_password("a-strong-maintenance-password")
    assert encoded != "a-strong-maintenance-password"
    assert password_hash.verify("a-strong-maintenance-password", encoded)


def test_access_token_contains_user_role():
    user = SimpleNamespace(id=42, username="operator", role="operator")
    token, expires_at = create_access_token(user)
    claims = decode_access_token(token)
    assert claims["sub"] == "42"
    assert claims["role"] == "operator"
    assert expires_at.isoformat()
