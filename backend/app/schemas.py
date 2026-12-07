from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field


class RegisterRequest(BaseModel):
    username: str = Field(..., min_length=2, max_length=32, pattern=r"^[a-zA-Z0-9_\-\u4e00-\u9fff]+$")
    password: str = Field(..., min_length=6, max_length=128)
    invite_code: str = Field(default="", max_length=64)


class LoginRequest(BaseModel):
    username: str = Field(..., min_length=1, max_length=32)
    password: str = Field(..., min_length=1, max_length=128)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(..., min_length=1, max_length=128)
    new_password: str = Field(..., min_length=6, max_length=128)


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user_id: str
    username: str


class UserInfo(BaseModel):
    user_id: str
    username: str
    created_at: str


class UserDataUpdate(BaseModel):
    is_encrypted: bool
    payload: str = Field(..., max_length=2_000_000)
    crypto_meta: dict[str, Any] | None = None


class UserDataResponse(BaseModel):
    user_id: str
    is_encrypted: bool
    payload: str
    crypto_meta: dict[str, Any] | None = None
    updated_at: str


class LeaderboardUpdate(BaseModel):
    nickname: str = Field(..., min_length=1, max_length=24)
    tonight_probability: float = Field(..., ge=1.0, le=99.0)


class LeaderboardEntry(BaseModel):
    nickname: str
    tonight_probability: float
    updated_at: str
    is_self: bool = False


class LeaderboardResponse(BaseModel):
    entries: list[LeaderboardEntry]
    self_enrolled: bool
    self_nickname: str | None = None
