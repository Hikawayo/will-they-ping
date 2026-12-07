import { useState, type FormEvent } from "react";
import { Lock } from "lucide-react";

interface UnlockModalProps {
  onUnlock: (secret: string, mode: "passphrase" | "recovery_key") => Promise<void>;
  onLogout: () => void;
}

export function UnlockModal({ onUnlock, onLogout }: UnlockModalProps) {
  const [mode, setMode] = useState<"passphrase" | "recovery_key">("passphrase");
  const [secret, setSecret] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await onUnlock(secret, mode);
    } catch {
      setError(mode === "passphrase" ? "加密口令不正确" : "恢复密钥无效");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="解锁隐私数据">
      <div className="modal-card stack-md">
        <div className="modal-head" style={{ marginBottom: 0 }}>
          <h2 className="modal-title" style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <Lock size={17} />
            解锁零知识数据
          </h2>
        </div>

        <div style={{ display: "flex", gap: 8 }}>
          <button
            type="button"
            className="btn-secondary"
            style={{
              flex: 1,
              borderColor: mode === "passphrase" ? "var(--brand)" : undefined,
              background: mode === "passphrase" ? "var(--brand-soft)" : undefined,
            }}
            onClick={() => {
              setMode("passphrase");
              setSecret("");
              setError("");
            }}
          >
            加密口令
          </button>
          <button
            type="button"
            className="btn-secondary"
            style={{
              flex: 1,
              borderColor: mode === "recovery_key" ? "var(--brand)" : undefined,
              background: mode === "recovery_key" ? "var(--brand-soft)" : undefined,
            }}
            onClick={() => {
              setMode("recovery_key");
              setSecret("");
              setError("");
            }}
          >
            恢复密钥
          </button>
        </div>

        <form className="stack-sm" onSubmit={handleSubmit}>
          <label className="field">
            <span className="field-label">
              {mode === "passphrase" ? "输入端到端加密口令" : "输入恢复密钥（WTP-...）"}
            </span>
            <input
              className="input"
              type={mode === "passphrase" ? "password" : "text"}
              autoComplete="current-password"
              required
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
            />
          </label>
          {error && <div className="notice-error">{error}</div>}
          <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
            <button type="submit" className="btn-cta" style={{ flex: 1 }} disabled={loading}>
              {loading ? "解密中…" : "解密"}
            </button>
            <button type="button" className="btn-secondary" onClick={onLogout}>
              退出
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
