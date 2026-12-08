from __future__ import annotations

import os
import secrets
from dataclasses import dataclass, field
from pathlib import Path


def _load_or_create_secret(db_path: Path) -> str:
    env_secret = os.getenv("WTP_JWT_SECRET", "").strip()
    if env_secret:
        return env_secret

    secret_file = db_path.parent / ".jwt_secret"
    try:
        db_path.parent.mkdir(parents=True, exist_ok=True)
        if secret_file.exists():
            stored = secret_file.read_text(encoding="utf-8").strip()
            if stored:
                return stored
        generated = secrets.token_urlsafe(48)
        secret_file.write_text(generated, encoding="utf-8")
        try:
            os.chmod(secret_file, 0o600)
        except OSError:
            pass
        return generated
    except OSError:
        return secrets.token_urlsafe(48)


def _parse_csv(raw: str) -> list[str]:
    return [item.strip() for item in raw.split(",") if item.strip()]


@dataclass
class Settings:
    db_path: Path = field(
        default_factory=lambda: Path(os.getenv("WTP_DB_PATH", "./data/will_they_ping.db"))
    )
    jwt_secret: str = ""
    jwt_algorithm: str = "HS256"
    jwt_expire_hours: int = field(
        default_factory=lambda: int(os.getenv("WTP_JWT_EXPIRE_HOURS", "720"))
    )
    invite_codes: list[str] = field(
        default_factory=lambda: _parse_csv(os.getenv("WTP_INVITE_CODES", ""))
    )
    cors_origins: list[str] = field(
        default_factory=lambda: _parse_csv(
            os.getenv("WTP_CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
        )
    )
    frontend_dist: Path = field(
        default_factory=lambda: Path(os.getenv("WTP_FRONTEND_DIST", "./frontend_dist"))
    )
    trusted_proxy_auth: bool = field(
        default_factory=lambda: os.getenv("WTP_TRUSTED_PROXY_AUTH", "").strip().lower()
        in {"1", "true", "yes", "on"}
    )
    sso_secret: str = field(
        default_factory=lambda: (
            os.getenv("SSO_SECRET") or os.getenv("WTP_SSO_SECRET") or ""
        ).strip()
    )
    sso_secret_file: Path = field(
        default_factory=lambda: Path(os.getenv("WTP_SSO_SECRET_FILE", "/srv/.sso_secret"))
    )
    sso_login_url: str = field(
        default_factory=lambda: os.getenv("WTP_SSO_LOGIN_URL", "").strip()
    )
    sso_app: str = field(
        default_factory=lambda: os.getenv("WTP_SSO_APP", "").strip()
    )

    def __post_init__(self) -> None:
        if not self.jwt_secret:
            self.jwt_secret = _load_or_create_secret(self.db_path)

    def resolved_sso_secret(self) -> bytes | None:
        if self.sso_secret:
            return self.sso_secret.encode("utf-8")
        try:
            if self.sso_secret_file.is_file():
                data = self.sso_secret_file.read_bytes().strip()
                if data:
                    return data
        except OSError:
            pass
        return None

    @property
    def sso_enabled(self) -> bool:
        return self.trusted_proxy_auth or self.resolved_sso_secret() is not None


def load_settings() -> Settings:
    return Settings()
