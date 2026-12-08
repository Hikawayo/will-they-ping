from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time
from typing import Any

SSO_COOKIE_NAME = "sso"


def _b64_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def _b64_decode(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def _sign_payload(payload: str, secret: bytes) -> str:
    digest = hmac.new(secret, payload.encode("ascii"), hashlib.sha256).digest()
    return _b64_encode(digest)


def sign_sso_token(email: str, secret: bytes, name: str = "", ttl: int = 30 * 86400) -> str:
    payload = _b64_encode(
        json.dumps(
            {"e": email.strip().lower(), "n": name, "exp": int(time.time()) + ttl},
            ensure_ascii=False,
            separators=(",", ":"),
        ).encode("utf-8")
    )
    return f"{payload}.{_sign_payload(payload, secret)}"


def verify_sso_token(token: str | None, secret: bytes | None) -> dict[str, str] | None:
    if not token or not secret or token.count(".") != 1:
        return None
    payload, mac = token.split(".", 1)
    try:
        expected = _sign_payload(payload, secret)
    except (UnicodeEncodeError, ValueError):
        return None
    if not hmac.compare_digest(mac, expected):
        return None
    try:
        data: Any = json.loads(_b64_decode(payload))
        expires = int(data.get("exp") or 0)
    except (ValueError, TypeError, AttributeError):
        return None
    if expires < time.time():
        return None
    email = data.get("e")
    if not isinstance(email, str) or "@" not in email:
        return None
    return {
        "email": email.strip().lower(),
        "name": str(data.get("n") or "").strip(),
    }
