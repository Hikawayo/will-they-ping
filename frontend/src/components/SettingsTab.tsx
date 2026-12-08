import { useRef, useState, type FormEvent } from "react";
import { Download, KeyRound, LogOut, Upload, X } from "lucide-react";
import { api, ApiError } from "../lib/api";
import { exportPayloadToJsonFile, sanitizeUserPayload } from "../lib/backup";
import type { AuthSession, UserConfig, UserPayload } from "../lib/types";

interface SettingsTabProps {
  session: AuthSession | null;
  ssoEnabled?: boolean;
  payload: UserPayload;
  onUpdateConfig: (patch: Partial<UserConfig>) => void;
  onImportPayload: (imported: UserPayload) => void;
  onLogout: () => void;
  onRequestLogin: () => void;
}

const WEEKDAYS = [
  { id: 1, label: "周一" },
  { id: 2, label: "周二" },
  { id: 3, label: "周三" },
  { id: 4, label: "周四" },
  { id: 5, label: "周五" },
  { id: 6, label: "周六" },
  { id: 7, label: "周日" },
];

export function SettingsTab({
  session,
  ssoEnabled = false,
  payload,
  onUpdateConfig,
  onImportPayload,
  onLogout,
  onRequestLogin,
}: SettingsTabProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  // Change password modal state
  const [showPwModal, setShowPwModal] = useState(false);
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState("");

  const { config } = payload;

  function toggleDay(dayId: number) {
    const exists = config.fixedOnTimeDays.includes(dayId);
    const next = exists
      ? config.fixedOnTimeDays.filter((d) => d !== dayId)
      : [...config.fixedOnTimeDays, dayId].sort((a, b) => a - b);
    onUpdateConfig({ fixedOnTimeDays: next, fixedOnTimeEnabled: next.length > 0 });
  }

  function handleFileSelected(file: File | undefined) {
    if (!file) return;
    setError("");
    setMessage("");
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const clean = sanitizeUserPayload(parsed);
        onImportPayload(clean);
        setMessage(`已导入 ${clean.records.length} 条记录`);
      } catch (err) {
        setError(err instanceof Error ? err.message : "导入失败");
      }
    };
    reader.readAsText(file, "utf-8");
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    if (!session) return;
    setPwError("");
    if (newPw.length < 6) {
      setPwError("新密码至少 6 位");
      return;
    }
    if (newPw !== confirmPw) {
      setPwError("两次输入的新密码不一致");
      return;
    }
    setPwBusy(true);
    try {
      await api.changePassword(session.accessToken, currentPw, newPw);
      setShowPwModal(false);
      setCurrentPw("");
      setNewPw("");
      setConfirmPw("");
      setMessage("登录密码已更新");
    } catch (err) {
      setPwError(err instanceof ApiError ? err.message : "修改密码失败");
    } finally {
      setPwBusy(false);
    }
  }

  return (
    <div className="stack-md">
      {message && <div className="notice-ok">{message}</div>}
      {error && <div className="notice-error">{error}</div>}

      {/* Workday & CN Holiday Recognition */}
      <section
        className="panel"
        style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}
      >
        <div>
          <h2 className="section-title" style={{ margin: 0 }}>节假日与周末识别</h2>
          <div style={{ fontSize: 13, color: "var(--ink-muted)", marginTop: 4 }}>
            自动跳过周末与中国大陆法定节假日（含 2026–2027 调休补班）
          </div>
        </div>
        <label
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            fontSize: 13,
            cursor: "pointer",
            flexShrink: 0,
          }}
        >
          <input
            type="checkbox"
            checked={config.skipRestDays}
            onChange={(e) => onUpdateConfig({ skipRestDays: e.target.checked })}
          />
          启用
        </label>
      </section>

      {/* Fixed On-Time Days */}
      <section className="panel stack-sm">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <h2 className="section-title" style={{ margin: 0 }}>固定准点下班日</h2>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={config.fixedOnTimeEnabled}
              onChange={(e) => onUpdateConfig({ fixedOnTimeEnabled: e.target.checked })}
            />
            启用
          </label>
        </div>

        <div className="weekday-chips">
          {WEEKDAYS.map((day) => {
            const active = config.fixedOnTimeDays.includes(day.id);
            return (
              <button
                key={day.id}
                type="button"
                className={`day-chip ${active ? "active" : ""}`}
                onClick={() => toggleDay(day.id)}
              >
                {day.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Local JSON Backup & Restore */}
      <section className="panel stack-sm">
        <h2 className="section-title" style={{ margin: 0 }}>数据备份与迁移</h2>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => exportPayloadToJsonFile(payload)}
          >
            <Download size={15} />
            导出 JSON 备份
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={15} />
            导入 JSON 恢复
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            style={{ display: "none" }}
            onChange={(e) => {
              handleFileSelected(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
      </section>

      {/* Account */}
      {session ? (
        <section
          className="panel"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          <span style={{ fontSize: 14, fontWeight: 600 }}>当前账号：{session.username}</span>
          <div style={{ display: "flex", gap: 8 }}>
            {!ssoEnabled && (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setPwError("");
                  setCurrentPw("");
                  setNewPw("");
                  setConfirmPw("");
                  setShowPwModal(true);
                }}
              >
                <KeyRound size={15} />
                修改密码
              </button>
            )}
            <button type="button" className="btn-secondary btn-danger" onClick={onLogout}>
              <LogOut size={15} />
              退出登录
            </button>
          </div>
        </section>
      ) : (
        <section
          className="panel"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          <span style={{ fontSize: 13, color: "var(--ink-muted)" }}>
            当前仅本地存储，登录后可多端同步并加入好友排行榜。
          </span>
          <button type="button" className="btn-secondary" onClick={onRequestLogin}>
            登录账号
          </button>
        </section>
      )}

      {/* Change Password Modal */}
      {showPwModal && (
        <div
          className="modal-backdrop"
          onClick={() => setShowPwModal(false)}
          role="dialog"
          aria-modal="true"
          aria-label="修改登录密码"
        >
          <div className="modal-card stack-md" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head" style={{ marginBottom: 0 }}>
              <h2 className="modal-title">修改登录密码</h2>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setShowPwModal(false)}
                aria-label="关闭"
              >
                <X size={18} />
              </button>
            </div>

            <form className="stack-sm" onSubmit={handleChangePassword}>
              <label className="field">
                <span className="field-label">当前密码</span>
                <input
                  className="input"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={currentPw}
                  onChange={(e) => setCurrentPw(e.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">新密码</span>
                <input
                  className="input"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={6}
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">确认新密码</span>
                <input
                  className="input"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={6}
                  value={confirmPw}
                  onChange={(e) => setConfirmPw(e.target.value)}
                />
              </label>
              {pwError && <div className="notice-error">{pwError}</div>}
              <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
                <button type="submit" className="btn-cta" style={{ flex: 1 }} disabled={pwBusy}>
                  {pwBusy ? "提交中…" : "确认修改"}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={pwBusy}
                  onClick={() => setShowPwModal(false)}
                >
                  取消
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
