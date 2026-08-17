from types import SimpleNamespace

from fastapi.testclient import TestClient

from app.config import settings
from app.main import app
from app.services.auth import (
    create_access_token,
    decode_access_token,
    hash_password,
    password_hash,
)
from app.services.login_limiter import (
    record_failure,
    reset_all_failures,
    retry_after_seconds,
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


def test_auth_cors_preflight_is_not_rejected(monkeypatch):
    monkeypatch.setattr(settings, "auth_enabled", True)

    with TestClient(app) as client:
        response = client.options(
            "/auth/me",
            headers={
                "Origin": "http://localhost:3000",
                "Access-Control-Request-Method": "GET",
                "Access-Control-Request-Headers": "authorization",
            },
        )

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://localhost:3000"


def test_login_limiter_locks_and_expires(monkeypatch):
    reset_all_failures()
    monkeypatch.setattr(settings, "auth_login_max_attempts", 3)
    monkeypatch.setattr(settings, "auth_login_window_seconds", 60)
    monkeypatch.setattr(settings, "auth_login_lockout_seconds", 120)
    key = "127.0.0.1:admin"

    assert record_failure(key, now=10) == 0
    assert record_failure(key, now=20) == 0
    assert record_failure(key, now=30) == 120
    assert retry_after_seconds(key, now=50) == 100
    assert retry_after_seconds(key, now=151) == 0
    reset_all_failures()
