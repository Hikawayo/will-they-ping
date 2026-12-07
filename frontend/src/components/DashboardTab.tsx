import { Trash2 } from "lucide-react";
import { formatPercent, type AntiAnxietyStats } from "../lib/algorithm";
import type { DailyRecord, UrgencyTag } from "../lib/types";

interface DashboardTabProps {
  stats: AntiAnxietyStats;
  records: DailyRecord[];
  onTagUrgency: (date: string, urgency: UrgencyTag) => void;
  onDeleteRecord: (date: string) => void;
}

const OVERTIME_LABEL: Record<DailyRecord["overtime"], string> = {
  on_time: "准点下班",
  voluntary: "主动加班",
  forced: "被迫加班",
};

const PING_LABEL: Record<DailyRecord["pingLevel"], string> = {
  0: "无人找",
  1: "留言 / 通话",
  2: "直拨手机",
};

export function DashboardTab({
  stats,
  records,
  onTagUrgency,
  onDeleteRecord,
}: DashboardTabProps) {
  return (
    <div className="stack-md">
      {/* Anti-Anxiety KPIs */}
      <section className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">准点平安连胜</div>
          <div className="kpi-value num">{stats.onTimeSafeStreak} 天</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">准点平安胜率</div>
          <div className="kpi-value num">
            {stats.onTimeSafeRatePercent !== null
              ? formatPercent(stats.onTimeSafeRatePercent)
              : "—"}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">空等加班次数</div>
          <div className="kpi-value num">{stats.emptyOvertimeCount} 次</div>
        </div>
      </section>

      {/* Mon-Fri Weekday Risk Heatmap */}
      <section className="panel">
        <h2 className="section-title">工作日风险热力图</h2>
        <div className="heatmap-grid">
          {stats.weekdayRisk.map((item) => {
            const levelClass =
              item.pingRatePercent === null
                ? ""
                : item.pingRatePercent < 15
                  ? "low"
                  : item.pingRatePercent <= 35
                    ? "mid"
                    : "high";
            return (
              <div key={item.weekday} className={`heat-cell ${levelClass}`}>
                <div className="heat-day">{item.label}</div>
                <div className="heat-val num">
                  {item.pingRatePercent !== null ? formatPercent(item.pingRatePercent) : "—"}
                </div>
                <div className="heat-meta num">{item.sampleCount} 天</div>
              </div>
            );
          })}
        </div>
      </section>

      {/* History Records */}
      <section className="panel">
        <h2 className="section-title">近期记录</h2>
        {records.length === 0 ? (
          <div style={{ color: "var(--ink-muted)", fontSize: 14 }}>暂无打卡记录</div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="list-table">
              <thead>
                <tr>
                  <th>日期</th>
                  <th>作息</th>
                  <th>打扰</th>
                  <th>复盘</th>
                  <th style={{ width: 44 }} />
                </tr>
              </thead>
              <tbody>
                {records.slice(0, 30).map((rec) => (
                  <tr key={rec.date}>
                    <td className="num">{rec.date}</td>
                    <td>{OVERTIME_LABEL[rec.overtime]}</td>
                    <td>{PING_LABEL[rec.pingLevel]}</td>
                    <td>
                      {rec.pingLevel === 0 ? (
                        <span style={{ color: "var(--ink-muted)" }}>—</span>
                      ) : rec.urgency ? (
                        <span>{rec.urgency === "urgent" ? "真·十万火急" : "虚惊一场"}</span>
                      ) : (
                        <span style={{ display: "inline-flex", gap: 4 }}>
                          <button
                            type="button"
                            className="btn-ghost"
                            style={{ height: 26, fontSize: 12 }}
                            onClick={() => onTagUrgency(rec.date, "false_alarm")}
                          >
                            虚惊一场
                          </button>
                          <button
                            type="button"
                            className="btn-ghost"
                            style={{ height: 26, fontSize: 12 }}
                            onClick={() => onTagUrgency(rec.date, "urgent")}
                          >
                            急事
                          </button>
                        </span>
                      )}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn-ghost"
                        style={{ height: 28, padding: "0 6px" }}
                        onClick={() => onDeleteRecord(rec.date)}
                        aria-label={`删除 ${rec.date}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
