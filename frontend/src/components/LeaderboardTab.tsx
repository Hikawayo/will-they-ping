import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { api, ApiError } from "../lib/api";
import { formatPercent, getStatusLabel } from "../lib/algorithm";
import type { AuthSession, LeaderboardEntry, UserConfig } from "../lib/types";

interface LeaderboardTabProps {
  session: AuthSession | null;
  config: UserConfig;
  tonightPercent: number;
  onUpdateConfig: (patch: Partial<UserConfig>) => void;
  onRequestLogin: () => void;
}

export function LeaderboardTab({
  session,
  config,
  tonightPercent,
  onUpdateConfig,
  onRequestLogin,
}: LeaderboardTabProps) {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [nickname, setNickname] = useState(config.leaderboardNickname || session?.username || "");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function fetchBoard() {
    if (!session) return;
    setLoading(true);
    setError("");
    try {
      const res = await api.getLeaderboard(session.accessToken);
      setEntries(res.entries);
      if (res.self_nickname && !nickname) {
        setNickname(res.self_nickname);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "加载排行榜失败");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void fetchBoard();
  }, [session?.accessToken]);

  async function handleJoinOrUpdate() {
    if (!session) return;
    const clean = nickname.trim();
    if (!clean) {
      setError("请输入展示昵称");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await api.putLeaderboard(session.accessToken, clean, tonightPercent);
      onUpdateConfig({ leaderboardEnabled: true, leaderboardNickname: clean });
      await fetchBoard();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "上报失败");
    } finally {
      setSaving(false);
    }
  }

  async function handleLeave() {
    if (!session) return;
    setSaving(true);
    setError("");
    try {
      await api.deleteLeaderboard(session.accessToken);
      onUpdateConfig({ leaderboardEnabled: false });
      await fetchBoard();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "退出失败");
    } finally {
      setSaving(false);
    }
  }

  if (!session) {
    return (
      <section className="panel stack-sm">
        <h2 className="section-title" style={{ margin: 0 }}>今夜最安稳榜</h2>
        <div style={{ color: "var(--ink-muted)", fontSize: 14 }}>
          登录后可选择加入好友安稳排行榜，仅上报展示昵称与今晚概率。
        </div>
        <div>
          <button type="button" className="btn-cta" onClick={onRequestLogin}>
            登录账号
          </button>
        </div>
      </section>
    );
  }

  return (
    <div className="stack-md">
      <section className="panel stack-sm">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <h2 className="section-title" style={{ margin: 0 }}>参与设置</h2>
          <span style={{ fontSize: 13, color: "var(--ink-muted)" }} className="num">
            当前概率 {formatPercent(tonightPercent)}
          </span>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <input
            className="input"
            style={{ flex: "1 1 180px" }}
            type="text"
            maxLength={24}
            placeholder="展示昵称"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
          />
          <button
            type="button"
            className="btn-cta"
            disabled={saving}
            onClick={handleJoinOrUpdate}
          >
            {config.leaderboardEnabled ? "更新榜单" : "加入排行榜"}
          </button>
          {config.leaderboardEnabled && (
            <button type="button" className="btn-secondary" disabled={saving} onClick={handleLeave}>
              退出榜单
            </button>
          )}
        </div>
        {error && <div className="notice-error">{error}</div>}
      </section>

      <section className="panel">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
          <h2 className="section-title" style={{ margin: 0 }}>今夜最安稳榜</h2>
          <button type="button" className="btn-ghost" onClick={fetchBoard} disabled={loading}>
            <RefreshCw size={14} />
            刷新
          </button>
        </div>

        {entries.length === 0 ? (
          <div style={{ color: "var(--ink-muted)", fontSize: 14 }}>暂无上榜成员</div>
        ) : (
          <table className="list-table">
            <thead>
              <tr>
                <th style={{ width: 52 }}>排名</th>
                <th>昵称</th>
                <th>今晚概率</th>
                <th>状态</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry, idx) => {
                const label = getStatusLabel(entry.tonight_probability);
                const pillClass =
                  entry.tonight_probability < 10
                    ? "status-pill"
                    : entry.tonight_probability <= 30
                      ? "status-pill warn"
                      : "status-pill high";
                return (
                  <tr key={`${entry.nickname}-${idx}`} className={entry.is_self ? "row-self" : ""}>
                    <td className="num">#{idx + 1}</td>
                    <td style={{ fontWeight: entry.is_self ? 700 : 400 }}>{entry.nickname}</td>
                    <td className="num" style={{ fontWeight: 700 }}>
                      {formatPercent(entry.tonight_probability)}
                    </td>
                    <td>
                      <span className={pillClass}>{label}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
