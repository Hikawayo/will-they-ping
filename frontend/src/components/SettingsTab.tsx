import { useRef, useState } from "react";
import { Copy, Download, Lock, LogOut, ShieldOff, Upload } from "lucide-react";
import { exportPayloadToJsonFile, sanitizeUserPayload } from "../lib/backup";
import { generateRecoveryKey } from "../lib/crypto";
import type { AuthSession, UserConfig, UserPayload } from "../lib/types";

interface SettingsTabProps {
  session: AuthSession | null;
  payload: UserPayload;
  isEncrypted: boolean;
  onUpdateConfig: (patch: Partial<UserConfig>) => void;
  onImportPayload: (imported: UserPayload) => void;
  onEnablePrivacyMode: (passphrase: string, recoveryKey: string) => Promise<void>;
  onDisablePrivacyMode: () => Promise<void>;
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
  payload,
  isEncrypted,
  onUpdateConfig,
  onImportPayload,
  onEnablePrivacyMode,
  onDisablePrivacyMode,
  onLogout,
  onRequestLogin,
}: SettingsTabProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  // Privacy mode setup modal state
  const [showPrivacySetup, setShowPrivacySetup] = useState(false);
  const [passphrase, setPassphrase] = useState("");
  const [confirmPass, setConfirmPass] = useState("");
  const [recoveryKey, setRecoveryKey] = useState("");
  const [savedConfirmed, setSavedConfirmed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  const { config } = payload;

  function toggleDay(dayId: number) {
    const exists = config.fixedOnTimeDays.includes(dayId);
    const next = exists
      ? config.fixedOnTimeDays.filter((d) => d !== dayId)
      : [...config.fixedOnTimeDays, dayId].sort((a, b) => a - b);
    onUpdateConfig({ fixedOnTimeDays: next, fixedOnTimeEnabled: next.length > 0 });
  }

  function handleStartPrivacySetup() {
    setError("");
    setPassphrase("");
    setConfirmPass("");
    setRecoveryKey(generateRecoveryKey());
    setSavedConfirmed(false);
    setCopied(false);
    setShowPrivacySetup(true);
  }

  async function handleCopyRecoveryKey() {
    try {
      await navigator.clipboard.writeText(recoveryKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("复制失败，请手动选中复制");
    }
  }

  async function handleConfirmEnablePrivacy() {
    setError("");
    if (passphrase.length < 6) {
      setError("加密口令至少 6 位");
      return;
    }
    if (passphrase !== confirmPass) {
      setError("两次输入的加密口令不一致");
      return;
    }
    if (!savedConfirmed) {
      setError("请先确认已妥善保存恢复密钥");
      return;
    }
    setBusy(true);
    try {
      await onEnablePrivacyMode(passphrase, recoveryKey);
      setShowPrivacySetup(false);
      setMessage("已切换为零知识隐私模式");
    } catch {
      setError("开启隐私模式失败");
    } finally {
      setBusy(false);
    }
  }

  async function handleDisablePrivacy() {
    setBusy(true);
    setError("");
    try {
      await onDisablePrivacyMode();
      setMessage("已切换回普通防丢模式");
    } catch {
      setError("切换模式失败");
    } finally {
      setBusy(false);
    }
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

  return (
    <div className="stack-md">
      {message && <div className="notice-ok">{message}</div>}
      {error && <div className="notice-error">{error}</div>}

      {/* Workday & CN Holiday Recognition */}
      <section className="panel" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <div>
          <h2 className="section-title" style={{ margin: 0 }}>节假日与周末识别</h2>
          <div style={{ fontSize: 13, color: "var(--ink-muted)", marginTop: 4 }}>
            自动跳过周末与中国大陆法定节假日（含 2026–2027 调休补班）
          </div>
        </div>
        <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, cursor: "pointer", flexShrink: 0 }}>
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
          <h2 className="section-title" style={{ margin: 0 }}>固定准点日</h2>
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

      {/* Dual-mode Encryption Architecture */}
      <section className="panel stack-sm">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <h2 className="section-title" style={{ margin: 0 }}>存储安全模式</h2>
          <span className="status-pill">{isEncrypted ? "零知识隐私模式" : "普通防丢模式"}</span>
        </div>

        {!session ? (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
            <span style={{ fontSize: 13, color: "var(--ink-muted)" }}>当前仅本地存储，登录后可启用云端同步与零知识加密。</span>
            <button type="button" className="btn-secondary" onClick={onRequestLogin}>
              登录账号
            </button>
          </div>
        ) : isEncrypted ? (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
            <span style={{ fontSize: 13, color: "var(--ink-muted)" }}>
              数据在浏览器端通过 AES-GCM 加密后上传，服务端仅存密文。
            </span>
            <button type="button" className="btn-secondary" disabled={busy} onClick={handleDisablePrivacy}>
              <ShieldOff size={15} />
              切回普通模式
            </button>
          </div>
        ) : (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
            <span style={{ fontSize: 13, color: "var(--ink-muted)" }}>
              可一键切换为端到端零知识加密，开启时将生成恢复密钥。
            </span>
            <button type="button" className="btn-secondary" disabled={busy} onClick={handleStartPrivacySetup}>
              <Lock size={15} />
              开启零知识加密
            </button>
          </div>
        )}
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
      {session && (
        <section className="panel" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <span style={{ fontSize: 14, fontWeight: 600 }}>当前账号：{session.username}</span>
          <button type="button" className="btn-secondary btn-danger" onClick={onLogout}>
            <LogOut size={15} />
            退出登录
          </button>
        </section>
      )}

      {/* Privacy Mode Setup Modal */}
      {showPrivacySetup && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="开启零知识隐私模式">
          <div className="modal-card stack-md">
            <div className="modal-head" style={{ marginBottom: 0 }}>
              <h2 className="modal-title">开启零知识隐私模式</h2>
            </div>

            <div className="stack-sm">
              <span className="field-label">恢复密钥（请务必复制保存到密码管理器或备忘录）</span>
              <div className="recovery-box">{recoveryKey}</div>
              <div>
                <button type="button" className="btn-secondary" style={{ height: 34 }} onClick={handleCopyRecoveryKey}>
                  <Copy size={14} />
                  {copied ? "已复制" : "复制恢复密钥"}
                </button>
              </div>
            </div>

            <label className="field">
              <span className="field-label">设置端到端加密口令</span>
              <input
                className="input"
                type="password"
                autoComplete="new-password"
                minLength={6}
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
              />
            </label>

            <label className="field">
              <span className="field-label">确认加密口令</span>
              <input
                className="input"
                type="password"
                autoComplete="new-password"
                minLength={6}
                value={confirmPass}
                onChange={(e) => setConfirmPass(e.target.value)}
              />
            </label>

            <label style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 13, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={savedConfirmed}
                onChange={(e) => setSavedConfirmed(e.target.checked)}
                style={{ marginTop: 3 }}
              />
              <span>我已保存恢复密钥，知晓忘记口令且丢失密钥将无法找回数据</span>
            </label>

            {error && <div className="notice-error">{error}</div>}

            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                className="btn-cta"
                style={{ flex: 1 }}
                disabled={busy}
                onClick={handleConfirmEnablePrivacy}
              >
                {busy ? "加密迁移中…" : "确认开启"}
              </button>
              <button
                type="button"
                className="btn-secondary"
                disabled={busy}
                onClick={() => setShowPrivacySetup(false)}
              >
                取消
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
