import { useState, type FormEvent } from "react";
import { api, ApiError } from "../lib/api";
import type { AuthSession } from "../lib/types";

interface AuthViewProps {
  inviteRequired: boolean;
  ssoEnabled?: boolean;
  ssoLoginUrl?: string;
  onAuthenticated: (session: AuthSession) => void;
  onContinueLocal: () => void;
}

export function AuthView({
  inviteRequired,
  ssoEnabled = false,
  ssoLoginUrl = "",
  onAuthenticated,
  onContinueLocal,
}: AuthViewProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const session =
        mode === "login"
          ? await api.login(username.trim(), password)
          : await api.register(username.trim(), password, inviteCode.trim());
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "无法连接到服务器");
    } finally {
      setSubmitting(false);
    }
  }

  if (ssoEnabled) {
    return (
      <div style={{ maxWidth: 420, margin: "28px auto 0" }}>
        <div className="hero-card stack-md">
          <button
            type="button"
            className="btn-cta"
            onClick={() => {
              if (ssoLoginUrl) {
                window.location.assign(ssoLoginUrl);
              } else {
                window.location.reload();
              }
            }}
          >
            前往统一登录
          </button>

          <div style={{ display: "flex", justifyContent: "center" }}>
            <button type="button" className="btn-ghost" onClick={onContinueLocal}>
              仅在本地浏览器使用
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 420, margin: "28px auto 0" }}>
      <div className="hero-card stack-md">
        <div style={{ display: "flex", gap: 8 }}>
          <button
            type="button"
            className={`btn-secondary ${mode === "login" ? "selected" : ""}`}
            style={{
              flex: 1,
              borderColor: mode === "login" ? "var(--brand)" : undefined,
              background: mode === "login" ? "var(--brand-soft)" : undefined,
            }}
            onClick={() => {
              setMode("login");
              setError("");
            }}
          >
            登录
          </button>
          <button
            type="button"
            className={`btn-secondary ${mode === "register" ? "selected" : ""}`}
            style={{
              flex: 1,
              borderColor: mode === "register" ? "var(--brand)" : undefined,
              background: mode === "register" ? "var(--brand-soft)" : undefined,
            }}
            onClick={() => {
              setMode("register");
              setError("");
            }}
          >
            注册
          </button>
        </div>

        <form className="stack-sm" onSubmit={handleSubmit}>
          <label className="field">
            <span className="field-label">用户名</span>
            <input
              className="input"
              name="username"
              type="text"
              autoComplete="username"
              required
              minLength={2}
              maxLength={32}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </label>

          <label className="field">
            <span className="field-label">密码</span>
            <input
              className="input"
              name="password"
              type="password"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              required
              minLength={6}
              maxLength={128}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>

          {mode === "register" && inviteRequired && (
            <label className="field">
              <span className="field-label">邀请码</span>
              <input
                className="input"
                name="invite_code"
                type="text"
                autoComplete="off"
                required
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
              />
            </label>
          )}

          {error && <div className="notice-error">{error}</div>}

          <button type="submit" className="btn-cta" disabled={submitting} style={{ marginTop: 6 }}>
            {submitting ? "处理中…" : mode === "login" ? "进入" : "创建账号"}
          </button>
        </form>

        <div style={{ display: "flex", justifyContent: "center" }}>
          <button type="button" className="btn-ghost" onClick={onContinueLocal}>
            仅在本地浏览器使用
          </button>
        </div>
      </div>
    </div>
  );
}
