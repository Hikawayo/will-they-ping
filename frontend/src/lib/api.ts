import type { AuthSession, CryptoMeta, LeaderboardEntry } from "./types";

const API_BASE = "/api";
const SESSION_KEY = "wtp_session_v1";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function loadSavedSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    if (parsed.accessToken && parsed.userId && parsed.username) {
      return parsed;
    }
  } catch {
    // ignore corrupted session
  }
  return null;
}

export function saveSession(session: AuthSession | null): void {
  try {
    if (!session) {
      localStorage.removeItem(SESSION_KEY);
    } else {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    }
  } catch {
    // ignore storage errors
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });
  if (!res.ok) {
    let detail = `请求失败 (${res.status})`;
    try {
      const body = (await res.json()) as { detail?: string };
      if (body.detail) detail = body.detail;
    } catch {
      // ignore non-json error body
    }
    throw new ApiError(res.status, detail);
  }
  return (await res.json()) as T;
}

export interface HealthResponse {
  status: string;
  invite_required: boolean;
  sso_enabled?: boolean;
  sso_login_url?: string;
  sso_app?: string;
}

export interface ServerUserData {
  user_id: string;
  is_encrypted: boolean;
  payload: string;
  crypto_meta: CryptoMeta | null;
  updated_at: string;
}

export interface ServerLeaderboard {
  entries: LeaderboardEntry[];
  self_enrolled: boolean;
  self_nickname: string | null;
}

export const api = {
  health: () => request<HealthResponse>("/health"),

  ssoLogin: async (): Promise<AuthSession> => {
    const data = await request<{
      access_token: string;
      user_id: string;
      username: string;
    }>("/auth/sso", { credentials: "same-origin" });
    return {
      accessToken: data.access_token,
      userId: data.user_id,
      username: data.username,
    };
  },

  register: async (username: string, password: string, inviteCode: string): Promise<AuthSession> => {
    const data = await request<{
      access_token: string;
      user_id: string;
      username: string;
    }>("/auth/register", {
      method: "POST",
      body: JSON.stringify({ username, password, invite_code: inviteCode }),
    });
    return {
      accessToken: data.access_token,
      userId: data.user_id,
      username: data.username,
    };
  },

  login: async (username: string, password: string): Promise<AuthSession> => {
    const data = await request<{
      access_token: string;
      user_id: string;
      username: string;
    }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });
    return {
      accessToken: data.access_token,
      userId: data.user_id,
      username: data.username,
    };
  },

  changePassword: (token: string, currentPassword: string, newPassword: string) =>
    request<{ status: string }>(
      "/auth/change-password",
      {
        method: "POST",
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
        }),
      },
      token
    ),

  getData: (token: string) => request<ServerUserData>("/data", {}, token),

  putData: (
    token: string,
    body: { is_encrypted: boolean; payload: string; crypto_meta: CryptoMeta | null }
  ) =>
    request<ServerUserData>(
      "/data",
      {
        method: "PUT",
        body: JSON.stringify(body),
      },
      token
    ),

  getLeaderboard: (token: string) => request<ServerLeaderboard>("/leaderboard", {}, token),

  putLeaderboard: (token: string, nickname: string, tonightProbability: number) =>
    request<LeaderboardEntry>(
      "/leaderboard",
      {
        method: "PUT",
        body: JSON.stringify({
          nickname,
          tonight_probability: tonightProbability,
        }),
      },
      token
    ),

  deleteLeaderboard: (token: string) =>
    request<{ status: string }>("/leaderboard", { method: "DELETE" }, token),
};
