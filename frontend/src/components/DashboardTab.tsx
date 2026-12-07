import { useEffect, useRef, useState } from "react";
import { Pencil, RotateCcw, Trash2, X } from "lucide-react";
import { formatPercent, type AntiAnxietyStats } from "../lib/algorithm";
import type {
  DailyRecord,
  OvertimeStatus,
  PingLevel,
  UrgencyTag,
} from "../lib/types";

interface DashboardTabProps {
  stats: AntiAnxietyStats;
  records: DailyRecord[];
  onSaveRecord: (record: DailyRecord) => void;
  onTagUrgency: (date: string, urgency: UrgencyTag) => void;
  onDeleteRecord: (date: string) => void;
}

const PAGE_SIZE = 30;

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

const OVERTIME_OPTIONS: { value: OvertimeStatus; label: string }[] = [
  { value: "on_time", label: "准点下班" },
  { value: "voluntary", label: "主动加班" },
  { value: "forced", label: "被迫加班" },
];

const PING_OPTIONS: { value: PingLevel; label: string }[] = [
  { value: 0, label: "无人找" },
  { value: 1, label: "留言 / 软件通话" },
  { value: 2, label: "直拨个人手机" },
];

export function DashboardTab({
  stats,
  records,
  onSaveRecord,
  onTagUrgency,
  onDeleteRecord,
}: DashboardTabProps) {
  const [rowActionMode, setRowActionMode] = useState<"delete" | "edit">("delete");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [deletedUndo, setDeletedUndo] = useState<DailyRecord | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  const [editingRecord, setEditingRecord] = useState<DailyRecord | null>(null);
  const [editOvertime, setEditOvertime] = useState<OvertimeStatus>("on_time");
  const [editPingLevel, setEditPingLevel] = useState<PingLevel>(0);
  const [editUrgency, setEditUrgency] = useState<UrgencyTag | undefined>(undefined);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
    };
  }, []);

  function openEditModal(rec: DailyRecord) {
    setEditingRecord(rec);
    setEditOvertime(rec.overtime);
    setEditPingLevel(rec.pingLevel);
    setEditUrgency(rec.pingLevel > 0 ? rec.urgency : undefined);
  }

  function handleSaveEdit() {
    if (!editingRecord) return;
    onSaveRecord({
      date: editingRecord.date,
      overtime: editOvertime,
      pingLevel: editPingLevel,
      ...(editPingLevel > 0 && editUrgency ? { urgency: editUrgency } : {}),
    });
    setEditingRecord(null);
  }

  function handleDeleteWithUndo(rec: DailyRecord) {
    onDeleteRecord(rec.date);
    setDeletedUndo(rec);
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
    }
    undoTimerRef.current = window.setTimeout(() => {
      setDeletedUndo(null);
      undoTimerRef.current = null;
    }, 5000);
  }

  function handleUndoDelete() {
    if (!deletedUndo) return;
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    onSaveRecord(deletedUndo);
    setDeletedUndo(null);
  }

  const visibleRecords = records.slice(0, visibleCount);
  const remainingCount = Math.max(0, records.length - visibleRecords.length);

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

      {/* Undo Banner after Delete */}
      {deletedUndo && (
        <div
          className="notice-ok"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
          }}
        >
          <span>已删除 {deletedUndo.date} 的记录</span>
          <button
            type="button"
            className="btn-secondary"
            style={{ height: 30, padding: "0 10px", fontSize: 13 }}
            onClick={handleUndoDelete}
          >
            <RotateCcw size={13} />
            <span>撤销</span>
          </button>
        </div>
      )}

      {/* History Records */}
      <section className="panel">
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            marginBottom: 12,
          }}
        >
          <h2 className="section-title" style={{ margin: 0 }}>
            近期记录
          </h2>
          {records.length > 0 && (
            <button
              type="button"
              className={`btn-secondary ${rowActionMode === "edit" ? "active-toggle" : ""}`}
              style={{ height: 32, padding: "0 10px", fontSize: 13 }}
              onClick={() =>
                setRowActionMode((prev) => (prev === "delete" ? "edit" : "delete"))
              }
            >
              {rowActionMode === "delete" ? (
                <>
                  <Pencil size={13} />
                  <span>切换编辑</span>
                </>
              ) : (
                <>
                  <Trash2 size={13} />
                  <span>切换删除</span>
                </>
              )}
            </button>
          )}
        </div>

        {records.length === 0 ? (
          <div style={{ color: "var(--ink-muted)", fontSize: 14 }}>暂无打卡记录</div>
        ) : (
          <>
            <table className="list-table records-table">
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
                {visibleRecords.map((rec) => (
                  <tr key={rec.date}>
                    <td className="num col-date">{rec.date}</td>
                    <td className="col-overtime">{OVERTIME_LABEL[rec.overtime]}</td>
                    <td className="col-ping">{PING_LABEL[rec.pingLevel]}</td>
                    <td className="col-urgency">
                      {rec.pingLevel === 0 ? (
                        <span style={{ color: "var(--ink-muted)" }}>—</span>
                      ) : rec.urgency ? (
                        <span>{rec.urgency === "urgent" ? "真·十万火急" : "虚惊一场"}</span>
                      ) : (
                        <span className="urgency-actions">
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
                    <td className="col-action">
                      {rowActionMode === "delete" ? (
                        <button
                          type="button"
                          className="btn-ghost"
                          style={{ height: 30, padding: "0 7px" }}
                          onClick={() => handleDeleteWithUndo(rec)}
                          aria-label={`删除 ${rec.date}`}
                        >
                          <Trash2 size={14} />
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn-ghost"
                          style={{ height: 30, padding: "0 7px", color: "var(--brand-ink)" }}
                          onClick={() => openEditModal(rec)}
                          aria-label={`编辑 ${rec.date}`}
                        >
                          <Pencil size={14} />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {remainingCount > 0 && (
              <div style={{ display: "flex", justifyContent: "center", marginTop: 12 }}>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ height: 34, fontSize: 13 }}
                  onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                >
                  展开更多（还有 {remainingCount} 条）
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {/* Edit Record Modal */}
      {editingRecord && (
        <div
          className="modal-backdrop"
          onClick={() => setEditingRecord(null)}
          role="dialog"
          aria-modal="true"
          aria-label="编辑打卡记录"
        >
          <div className="modal-card stack-md" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head" style={{ marginBottom: 0 }}>
              <h2 className="modal-title num">编辑记录 · {editingRecord.date}</h2>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setEditingRecord(null)}
                aria-label="关闭"
              >
                <X size={18} />
              </button>
            </div>

            <div className="stack-sm">
              <span className="field-label">加班状态</span>
              <div className="choice-group">
                {OVERTIME_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className={`choice-btn ${editOvertime === opt.value ? "selected" : ""}`}
                    onClick={() => setEditOvertime(opt.value)}
                  >
                    <span className="choice-title">{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="stack-sm">
              <span className="field-label">下班后打扰等级</span>
              <div className="choice-group">
                {PING_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className={`choice-btn ${editPingLevel === opt.value ? "selected" : ""}`}
                    onClick={() => {
                      setEditPingLevel(opt.value);
                      if (opt.value === 0) setEditUrgency(undefined);
                    }}
                  >
                    <span className="choice-title">{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {editPingLevel > 0 && (
              <div className="stack-sm">
                <span className="field-label">事后复盘（可选）</span>
                <div className="choice-group two-col">
                  <button
                    type="button"
                    className={`choice-btn ${editUrgency === "false_alarm" ? "selected" : ""}`}
                    onClick={() =>
                      setEditUrgency(editUrgency === "false_alarm" ? undefined : "false_alarm")
                    }
                  >
                    <span className="choice-title">虚惊一场</span>
                  </button>
                  <button
                    type="button"
                    className={`choice-btn ${editUrgency === "urgent" ? "selected" : ""}`}
                    onClick={() =>
                      setEditUrgency(editUrgency === "urgent" ? undefined : "urgent")
                    }
                  >
                    <span className="choice-title">真·十万火急</span>
                  </button>
                </div>
              </div>
            )}

            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="btn-cta" style={{ flex: 1 }} onClick={handleSaveEdit}>
                保存修改
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setEditingRecord(null)}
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
