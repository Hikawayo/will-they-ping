from __future__ import annotations

import json
import secrets
from datetime import datetime, timezone
from typing import Any

from fastapi import Depends, FastAPI, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from fastapi.staticfiles import StaticFiles

from app.auth import (
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)
from app.config import Settings, load_settings
from app.database import Database
from app.sso import SSO_COOKIE_NAME, verify_sso_token
from app.schemas import (
    AuthResponse,
    ChangePasswordRequest,
    LeaderboardEntry,
    LeaderboardResponse,
    LeaderboardUpdate,
    LoginRequest,
    RegisterRequest,
    UserDataResponse,
    UserDataUpdate,
    UserInfo,
)

_bearer_scheme = HTTPBearer(auto_error=False)


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def create_app(settings: Settings | None = None) -> FastAPI:
    cfg = settings or load_settings()
    db = Database(cfg.db_path)

    app = FastAPI(
        title="will-they-ping API",
        docs_url=None,
        redoc_url=None,
    )

    if cfg.cors_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=cfg.cors_origins,
            allow_credentials=True,
            allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
            allow_headers=["Authorization", "Content-Type"],
        )

    def get_current_user(
        credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    ) -> dict[str, Any]:
        if credentials is None or credentials.scheme.lower() != "bearer":
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="未登录或会话已失效",
            )
        claims = decode_access_token(
            credentials.credentials,
            secret=cfg.jwt_secret,
            algorithm=cfg.jwt_algorithm,
        )
        if not claims or not claims.get("sub"):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="登录凭证无效或已过期",
            )
        user_id = str(claims["sub"])
        with db.connection() as conn:
            row = conn.execute(
                "SELECT id, username, created_at FROM users WHERE id = ?",
                (user_id,),
            ).fetchone()
        if not row:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="账号不存在",
            )
        return dict(row)

    @app.get("/api/health")
    def health() -> dict[str, Any]:
        return {
            "status": "ok",
            "invite_required": len(cfg.invite_codes) > 0,
            "sso_enabled": cfg.sso_enabled,
            "sso_login_url": cfg.sso_login_url,
            "sso_app": cfg.sso_app,
        }

    @app.get("/api/auth/sso", response_model=AuthResponse)
    def sso_login(request: Request) -> AuthResponse:
        if not cfg.sso_enabled:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="未启用统一登录 SSO",
            )

        sso_username = ""
        sso_secret = cfg.resolved_sso_secret()
        if sso_secret is not None:
            identity = verify_sso_token(request.cookies.get(SSO_COOKIE_NAME), sso_secret)
            if identity:
                sso_username = identity["email"]

        if not sso_username and cfg.trusted_proxy_auth:
            sso_username = (request.headers.get("Remote-User") or "").strip()

        if not sso_username:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="未检测到统一登录状态",
            )

        with db.connection() as conn:
            row = conn.execute(
                "SELECT id, username FROM users "
                "WHERE username = ? OR LOWER(username) = LOWER(?) LIMIT 1",
                (sso_username, sso_username),
            ).fetchone()
            if row:
                user_id = row["id"]
                username = row["username"]
            else:
                user_id = secrets.token_hex(16)
                username = sso_username
                now = _utc_now()
                pw_hash = hash_password(secrets.token_urlsafe(32))
                conn.execute(
                    "INSERT INTO users (id, username, password_hash, created_at) VALUES (?, ?, ?, ?)",
                    (user_id, username, pw_hash, now),
                )
                conn.execute(
                    "INSERT INTO user_data (user_id, is_encrypted, payload, crypto_meta, updated_at) "
                    "VALUES (?, 0, '{}', NULL, ?)",
                    (user_id, now),
                )

        token = create_access_token(
            user_id=user_id,
            username=username,
            secret=cfg.jwt_secret,
            algorithm=cfg.jwt_algorithm,
            expire_hours=cfg.jwt_expire_hours,
        )
        return AuthResponse(access_token=token, user_id=user_id, username=username)

    @app.post("/api/auth/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
    def register(body: RegisterRequest) -> AuthResponse:
        if cfg.invite_codes:
            matched = any(
                secrets.compare_digest(body.invite_code.strip(), code)
                for code in cfg.invite_codes
            )
            if not matched:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="邀请码无效",
                )

        username = body.username.strip()
        user_id = secrets.token_hex(16)
        now = _utc_now()
        pw_hash = hash_password(body.password)

        with db.connection() as conn:
            existing = conn.execute(
                "SELECT id FROM users WHERE username = ?",
                (username,),
            ).fetchone()
            if existing:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="该用户名已被使用",
                )
            conn.execute(
                "INSERT INTO users (id, username, password_hash, created_at) VALUES (?, ?, ?, ?)",
                (user_id, username, pw_hash, now),
            )
            conn.execute(
                "INSERT INTO user_data (user_id, is_encrypted, payload, crypto_meta, updated_at) "
                "VALUES (?, 0, '{}', NULL, ?)",
                (user_id, now),
            )

        token = create_access_token(
            user_id=user_id,
            username=username,
            secret=cfg.jwt_secret,
            algorithm=cfg.jwt_algorithm,
            expire_hours=cfg.jwt_expire_hours,
        )
        return AuthResponse(access_token=token, user_id=user_id, username=username)

    @app.post("/api/auth/login", response_model=AuthResponse)
    def login(body: LoginRequest) -> AuthResponse:
        username = body.username.strip()
        with db.connection() as conn:
            row = conn.execute(
                "SELECT id, username, password_hash FROM users WHERE username = ?",
                (username,),
            ).fetchone()
        if not row or not verify_password(row["password_hash"], body.password):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="用户名或密码错误",
            )
        token = create_access_token(
            user_id=row["id"],
            username=row["username"],
            secret=cfg.jwt_secret,
            algorithm=cfg.jwt_algorithm,
            expire_hours=cfg.jwt_expire_hours,
        )
        return AuthResponse(access_token=token, user_id=row["id"], username=row["username"])

    @app.get("/api/auth/me", response_model=UserInfo)
    def me(current_user: dict[str, Any] = Depends(get_current_user)) -> UserInfo:
        return UserInfo(
            user_id=current_user["id"],
            username=current_user["username"],
            created_at=current_user["created_at"],
        )

    @app.post("/api/auth/change-password")
    def change_password(
        body: ChangePasswordRequest,
        current_user: dict[str, Any] = Depends(get_current_user),
    ) -> dict[str, str]:
        with db.connection() as conn:
            row = conn.execute(
                "SELECT password_hash FROM users WHERE id = ?",
                (current_user["id"],),
            ).fetchone()
            if not row or not verify_password(row["password_hash"], body.current_password):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="当前密码不正确",
                )
            new_hash = hash_password(body.new_password)
            conn.execute(
                "UPDATE users SET password_hash = ? WHERE id = ?",
                (new_hash, current_user["id"]),
            )
        return {"status": "ok"}

    @app.get("/api/data", response_model=UserDataResponse)
    def get_user_data(current_user: dict[str, Any] = Depends(get_current_user)) -> UserDataResponse:
        with db.connection() as conn:
            row = conn.execute(
                "SELECT user_id, is_encrypted, payload, crypto_meta, updated_at "
                "FROM user_data WHERE user_id = ?",
                (current_user["id"],),
            ).fetchone()
        if not row:
            now = _utc_now()
            return UserDataResponse(
                user_id=current_user["id"],
                is_encrypted=False,
                payload="{}",
                crypto_meta=None,
                updated_at=now,
            )
        meta = json.loads(row["crypto_meta"]) if row["crypto_meta"] else None
        return UserDataResponse(
            user_id=row["user_id"],
            is_encrypted=bool(row["is_encrypted"]),
            payload=row["payload"],
            crypto_meta=meta,
            updated_at=row["updated_at"],
        )

    @app.put("/api/data", response_model=UserDataResponse)
    def update_user_data(
        body: UserDataUpdate,
        current_user: dict[str, Any] = Depends(get_current_user),
    ) -> UserDataResponse:
        if body.is_encrypted and not body.crypto_meta:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="隐私模式必须提供加密元数据",
            )
        if not body.is_encrypted:
            try:
                json.loads(body.payload)
            except json.JSONDecodeError as exc:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="普通模式数据必须为有效 JSON",
                ) from exc

        now = _utc_now()
        meta_str = json.dumps(body.crypto_meta, ensure_ascii=False) if body.is_encrypted else None
        with db.connection() as conn:
            conn.execute(
                "INSERT INTO user_data (user_id, is_encrypted, payload, crypto_meta, updated_at) "
                "VALUES (?, ?, ?, ?, ?) "
                "ON CONFLICT(user_id) DO UPDATE SET "
                "is_encrypted = excluded.is_encrypted, "
                "payload = excluded.payload, "
                "crypto_meta = excluded.crypto_meta, "
                "updated_at = excluded.updated_at",
                (current_user["id"], int(body.is_encrypted), body.payload, meta_str, now),
            )
        return UserDataResponse(
            user_id=current_user["id"],
            is_encrypted=body.is_encrypted,
            payload=body.payload,
            crypto_meta=body.crypto_meta if body.is_encrypted else None,
            updated_at=now,
        )

    @app.get("/api/leaderboard", response_model=LeaderboardResponse)
    def get_leaderboard(
        current_user: dict[str, Any] = Depends(get_current_user),
    ) -> LeaderboardResponse:
        with db.connection() as conn:
            rows = conn.execute(
                "SELECT user_id, nickname, tonight_probability, updated_at "
                "FROM leaderboard "
                "ORDER BY tonight_probability ASC, updated_at DESC "
                "LIMIT 100"
            ).fetchall()
        entries: list[LeaderboardEntry] = []
        self_enrolled = False
        self_nickname: str | None = None
        for row in rows:
            is_self = row["user_id"] == current_user["id"]
            if is_self:
                self_enrolled = True
                self_nickname = row["nickname"]
            entries.append(
                LeaderboardEntry(
                    nickname=row["nickname"],
                    tonight_probability=round(float(row["tonight_probability"]), 1),
                    updated_at=row["updated_at"],
                    is_self=is_self,
                )
            )
        return LeaderboardResponse(
            entries=entries,
            self_enrolled=self_enrolled,
            self_nickname=self_nickname,
        )

    @app.put("/api/leaderboard", response_model=LeaderboardEntry)
    def upsert_leaderboard(
        body: LeaderboardUpdate,
        current_user: dict[str, Any] = Depends(get_current_user),
    ) -> LeaderboardEntry:
        nickname = body.nickname.strip()
        if not nickname:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="展示昵称不能为空",
            )
        prob = round(float(body.tonight_probability), 1)
        now = _utc_now()
        with db.connection() as conn:
            conn.execute(
                "INSERT INTO leaderboard (user_id, nickname, tonight_probability, updated_at) "
                "VALUES (?, ?, ?, ?) "
                "ON CONFLICT(user_id) DO UPDATE SET "
                "nickname = excluded.nickname, "
                "tonight_probability = excluded.tonight_probability, "
                "updated_at = excluded.updated_at",
                (current_user["id"], nickname, prob, now),
            )
        return LeaderboardEntry(
            nickname=nickname,
            tonight_probability=prob,
            updated_at=now,
            is_self=True,
        )

    @app.delete("/api/leaderboard")
    def leave_leaderboard(
        current_user: dict[str, Any] = Depends(get_current_user),
    ) -> dict[str, str]:
        with db.connection() as conn:
            conn.execute("DELETE FROM leaderboard WHERE user_id = ?", (current_user["id"],))
        return {"status": "ok"}

    # Serve static built frontend if present
    dist_dir = cfg.frontend_dist
    if dist_dir.exists() and (dist_dir / "index.html").exists():
        assets_dir = dist_dir / "assets"
        if assets_dir.exists():
            app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

        @app.get("/{full_path:path}")
        def serve_spa(full_path: str) -> FileResponse:
            candidate = (dist_dir / full_path).resolve()
            if full_path and candidate.is_file() and str(candidate).startswith(str(dist_dir.resolve())):
                return FileResponse(candidate)
            return FileResponse(dist_dir / "index.html")

    return app


app = create_app()
