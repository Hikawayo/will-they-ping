from __future__ import annotations

import json
from pathlib import Path

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


def _make_client(
    tmp_path: Path,
    invite_codes: list[str] | None = None,
    *,
    trusted_proxy_auth: bool = False,
    sso_secret: str = "",
) -> TestClient:
    settings = Settings(
        db_path=tmp_path / "test.db",
        jwt_secret="test-secret-key-for-unit-tests-only-1234567890",
        invite_codes=invite_codes or [],
        cors_origins=["http://localhost:5173"],
        trusted_proxy_auth=trusted_proxy_auth,
        sso_secret=sso_secret,
        sso_secret_file=tmp_path / "missing_sso_secret",
    )
    return TestClient(create_app(settings))


def test_health_and_invite_code_enforcement(tmp_path: Path) -> None:
    client = _make_client(tmp_path, invite_codes=["FRIENDS2026"])

    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json() == {
        "status": "ok",
        "invite_required": True,
        "sso_enabled": False,
        "sso_login_url": "",
        "sso_app": "",
    }

    bad = client.post(
        "/api/auth/register",
        json={"username": "alice", "password": "password123", "invite_code": "WRONG"},
    )
    assert bad.status_code == 403

    ok = client.post(
        "/api/auth/register",
        json={"username": "alice", "password": "password123", "invite_code": "FRIENDS2026"},
    )
    assert ok.status_code == 201
    token = ok.json()["access_token"]
    assert token

    dup = client.post(
        "/api/auth/register",
        json={"username": "alice", "password": "password123", "invite_code": "FRIENDS2026"},
    )
    assert dup.status_code == 409


def test_login_and_dual_mode_data_storage(tmp_path: Path) -> None:
    client = _make_client(tmp_path)

    reg = client.post(
        "/api/auth/register",
        json={"username": "bob", "password": "secret-password"},
    )
    assert reg.status_code == 201

    wrong_login = client.post(
        "/api/auth/login",
        json={"username": "bob", "password": "wrong-password"},
    )
    assert wrong_login.status_code == 401

    login = client.post(
        "/api/auth/login",
        json={"username": "bob", "password": "secret-password"},
    )
    assert login.status_code == 200
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

    # Normal mode save
    plain_payload = json.dumps({"records": [{"date": "2026-12-07", "overtime": "on_time", "pingLevel": 0}]})
    put_plain = client.put(
        "/api/data",
        headers=headers,
        json={"is_encrypted": False, "payload": plain_payload, "crypto_meta": None},
    )
    assert put_plain.status_code == 200
    assert put_plain.json()["is_encrypted"] is False

    # Privacy mode requires crypto_meta
    bad_enc = client.put(
        "/api/data",
        headers=headers,
        json={"is_encrypted": True, "payload": "YWJjZA==", "crypto_meta": None},
    )
    assert bad_enc.status_code == 400

    # Privacy mode save
    meta = {"version": 1, "alg": "AES-GCM", "iv": "dGVzdGl2"}
    put_enc = client.put(
        "/api/data",
        headers=headers,
        json={"is_encrypted": True, "payload": "Y2lwaGVydGV4dA==", "crypto_meta": meta},
    )
    assert put_enc.status_code == 200
    fetched = client.get("/api/data", headers=headers)
    assert fetched.status_code == 200
    assert fetched.json()["is_encrypted"] is True
    assert fetched.json()["payload"] == "Y2lwaGVydGV4dA=="
    assert fetched.json()["crypto_meta"] == meta


def test_leaderboard_ordering_and_opt_out(tmp_path: Path) -> None:
    client = _make_client(tmp_path)

    u1 = client.post("/api/auth/register", json={"username": "user1", "password": "password123"}).json()
    u2 = client.post("/api/auth/register", json={"username": "user2", "password": "password123"}).json()

    h1 = {"Authorization": f"Bearer {u1['access_token']}"}
    h2 = {"Authorization": f"Bearer {u2['access_token']}"}

    assert client.put("/api/leaderboard", headers=h1, json={"nickname": "稳健选手", "tonight_probability": 22.4}).status_code == 200
    assert client.put("/api/leaderboard", headers=h2, json={"nickname": "准点之王", "tonight_probability": 6.8}).status_code == 200

    board = client.get("/api/leaderboard", headers=h1)
    assert board.status_code == 200
    data = board.json()
    assert data["self_enrolled"] is True
    assert data["self_nickname"] == "稳健选手"
    assert [e["nickname"] for e in data["entries"]] == ["准点之王", "稳健选手"]

    assert client.delete("/api/leaderboard", headers=h1).status_code == 200
    after = client.get("/api/leaderboard", headers=h1).json()
    assert after["self_enrolled"] is False
    assert len(after["entries"]) == 1


def test_unified_sso_cookie_and_proxy_login(tmp_path: Path) -> None:
    from app.sso import SSO_COOKIE_NAME, sign_sso_token

    secret = "shared-sso-secret-for-tests-1234567890"
    client = _make_client(tmp_path, sso_secret=secret, trusted_proxy_auth=True)

    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["sso_enabled"] is True

    # Unauthenticated request returns 401
    assert client.get("/api/auth/sso").status_code == 401

    # Tampered or expired sso cookie is rejected
    expired = sign_sso_token("alice@example.com", secret.encode("utf-8"), ttl=-10)
    assert client.get("/api/auth/sso", cookies={SSO_COOKIE_NAME: expired}).status_code == 401
    assert client.get("/api/auth/sso", cookies={SSO_COOKIE_NAME: "bad.token"}).status_code == 401

    # Valid shared sso cookie logs in seamlessly
    valid = sign_sso_token("Alice@Example.com", secret.encode("utf-8"), name="Alice")
    res = client.get("/api/auth/sso", cookies={SSO_COOKIE_NAME: valid})
    assert res.status_code == 200
    body = res.json()
    assert body["username"] == "alice@example.com"
    assert body["access_token"]

    # Remote-User fallback maps to the same user (case-insensitive)
    res2 = client.get("/api/auth/sso", headers={"Remote-User": "Alice@Example.com"})
    assert res2.status_code == 200
    assert res2.json()["user_id"] == body["user_id"]

