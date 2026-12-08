import { useState } from "react";
import { Calendar } from "lucide-react";
import {
  formatLocalDate,
  formatPercent,
  getPreviousDateStr,
  type PredictionResult,
} from "../lib/algorithm";
import { getDayInfo, getPreviousWorkday } from "../lib/workday";
import type {
  DailyRecord,
  OvertimeStatus,
  PingLevel,
  UrgencyTag,
  UserConfig,
} from "../lib/types";

interface OverviewTabProps {
  records: DailyRecord[];
  config: UserConfig;
  prediction: PredictionResult;
  onSaveRecord: (record: DailyRecord) => void;
  onTagUrgency: (date: string, urgency: UrgencyTag) => void;
  onDismissFixedDayBanner: () => void;
  onOpenSettings: () => void;
}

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

export function OverviewTab({
  records,
  config,
  prediction,
  onSaveRecord,
  onTagUrgency,
  onDismissFixedDayBanner,
  onOpenSettings,
}: OverviewTabProps) {
  const todayStr = formatLocalDate(new Date());
  const yesterdayStr = getPreviousDateStr(todayStr);

  const todayInfo = getDayInfo(todayStr, config.skipRestDays);
  const prevWorkday = getPreviousWorkday(todayStr, config.skipRestDays);
  const isPrevYesterday = prevWorkday.date === yesterdayStr;

  const hasPrevWorkday = records.some((r) => r.date === prevWorkday.date);
  const untaggedPing = records.find((r) => r.pingLevel > 0 && !r.urgency);

  const defaultFormDate = todayInfo.isWorkday ? todayStr : prevWorkday.date;
  const [showForm, setShowForm] = useState(false);
  const [date, setDate] = useState(defaultFormDate);
  const [overtime, setOvertime] = useState<OvertimeStatus>("on_time");
  const [pingLevel, setPingLevel] = useState<PingLevel>(0);
  const [urgency, setUrgency] = useState<UrgencyTag | undefined>(undefined);
  const [justSaved, setJustSaved] = useState("");

  function loadDateIntoForm(targetDate: string) {
    setDate(targetDate);
    const existing = records.find((r) => r.date === targetDate);
    if (existing) {
      setOvertime(existing.overtime);
      setPingLevel(existing.pingLevel);
      setUrgency(existing.pingLevel > 0 ? existing.urgency : undefined);
    } else {
      setOvertime("on_time");
      setPingLevel(0);
      setUrgency(undefined);
    }
  }

  function openFormForDate(targetDate: string) {
    loadDateIntoForm(targetDate);
    setShowForm(true);
  }

  function handleQuickPrevWorkdaySafe() {
    onSaveRecord({ date: prevWorkday.date, overtime: "on_time", pingLevel: 0 });
    setJustSaved(`已记录 ${prevWorkday.date} 准点且平安`);
    setTimeout(() => setJustSaved(""), 2600);
  }

  function handleSubmitCheckin() {
    const isUpdate = records.some((r) => r.date === date);
    const rec: DailyRecord = {
      date,
      overtime,
      pingLevel,
      ...(pingLevel > 0 && urgency ? { urgency } : {}),
    };
    onSaveRecord(rec);
    setShowForm(false);
    setJustSaved(isUpdate ? `已更新 ${date} 打卡记录` : `已保存 ${date} 打卡记录`);
    setTimeout(() => setJustSaved(""), 2600);
  }

  const editingExisting = records.some((r) => r.date === date);
  const hasTodayRecord = records.some((r) => r.date === todayStr);

  const pillClass = !todayInfo.isWorkday
    ? "status-pill"
    : prediction.tonightPercent < 10
      ? "status-pill"
      : prediction.tonightPercent <= 30
        ? "status-pill warn"
        : "status-pill high";

  const showFixedDayGuide =
    records.length > 0 && !config.fixedOnTimeEnabled && !config.dismissedFixedDayBanner;

  const heroTitle = !todayInfo.isWorkday
    ? `今日休息 · ${todayInfo.label}`
    : todayInfo.kind === "makeup_workday"
      ? "今晚有人找我的概率 · 调休补班"
      : prediction.isTodayFixedOnTimeDay
        ? "今晚有人找我的概率 · 固定准点下班日"
        : "今晚有人找我的概率";

  const prevWorkdayLabel = isPrevYesterday
    ? `昨晚（${prevWorkday.date}）`
    : `上个工作日（${prevWorkday.date} ${prevWorkday.weekdayLabel}）`;

  return (
    <div className="stack-md">
      {/* Primary Probability Hero Card (selective asymmetric corner + 2px border) */}
      <section className="hero-card">
        <div className="hero-top">
          <div>
            <div className="hero-label">{heroTitle}</div>
            <div className="hero-prob-row">
              <span className="hero-prob num">
                {todayInfo.isWorkday ? formatPercent(prediction.tonightPercent) : "安心休息"}
              </span>
              <span className={pillClass}>
                {todayInfo.isWorkday ? prediction.statusLabel : todayInfo.label}
              </span>
            </div>
          </div>
        </div>

        <div className="hero-subline num">
          <span>
            {todayInfo.isWorkday ? "今晚有人找：" : "下个工作日参考："}
            <strong>{formatPercent(prediction.tonightPercent)}</strong>
          </span>
          <span className="hero-divider">|</span>
          <span>
            真正急事概率：
            <strong>
              {prediction.urgentPercent !== null ? formatPercent(prediction.urgentPercent) : "待补录"}
            </strong>
          </span>
        </div>

        <div className="hero-actions">
          <button
            type="button"
            className="btn-cta"
            onClick={() => {
              if (showForm) {
                setShowForm(false);
              } else {
                openFormForDate(defaultFormDate);
              }
            }}
          >
            {showForm ? "收起打卡" : todayInfo.isWorkday && hasTodayRecord ? "修改今日记录" : "记一笔"}
          </button>
        </div>
      </section>

      {justSaved && <div className="notice-ok">{justSaved}</div>}

      {/* Single 3-second previous-workday quick confirm card */}
      {!hasPrevWorkday && !showForm && (
        <section className="quick-card">
          <span className="quick-card-text">{prevWorkdayLabel}准点下班且平安无事？</span>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="btn-secondary" onClick={handleQuickPrevWorkdaySafe}>
              一键确认
            </button>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => openFormForDate(prevWorkday.date)}
            >
              并非如此
            </button>
          </div>
        </section>
      )}

      {/* Pending next-day false-alarm tagging */}
      {untaggedPing && (
        <section
          className="panel-tinted"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <span style={{ fontSize: 14, fontWeight: 600, color: "var(--ink-deep)" }}>
            回看 {untaggedPing.date} 那次打扰，事后属于：
          </span>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => onTagUrgency(untaggedPing.date, "false_alarm")}
            >
              虚惊一场
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => onTagUrgency(untaggedPing.date, "urgent")}
            >
              真·十万火急
            </button>
          </div>
        </section>
      )}

      {/* Gentle non-blocking fixed-on-time-day guide */}
      {showFixedDayGuide && (
        <div className="guide-bar">
          <span>团队有每周固定不加班日？配置后可让预测更贴合实际。</span>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              type="button"
              className="btn-secondary"
              style={{ height: 32 }}
              onClick={onOpenSettings}
            >
              前往设置
            </button>
            <button
              type="button"
              className="btn-ghost"
              style={{ height: 32 }}
              onClick={onDismissFixedDayBanner}
            >
              暂不需要
            </button>
          </div>
        </div>
      )}

      {/* 3-second Enum Check-in Form with automatic pre-fill for existing dates */}
      {showForm && (
        <section className="panel stack-md">
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <h3 className="section-title" style={{ margin: 0 }}>
                {editingExisting ? "修改记录" : "每日打卡"}
              </h3>
              {editingExisting && <span className="status-pill">已有记录</span>}
            </div>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13 }}>
              <Calendar size={14} />
              <input
                type="date"
                className="input"
                style={{ height: 32 }}
                value={date}
                max={todayStr}
                onChange={(e) => loadDateIntoForm(e.target.value)}
              />
            </label>
          </div>

          <div className="stack-sm">
            <span className="field-label">加班状态</span>
            <div className="choice-group">
              {OVERTIME_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`choice-btn ${overtime === opt.value ? "selected" : ""}`}
                  onClick={() => setOvertime(opt.value)}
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
                  className={`choice-btn ${pingLevel === opt.value ? "selected" : ""}`}
                  onClick={() => {
                    setPingLevel(opt.value);
                    if (opt.value === 0) setUrgency(undefined);
                  }}
                >
                  <span className="choice-title">{opt.label}</span>
                </button>
              ))}
            </div>
          </div>

          {pingLevel > 0 && (
            <div className="stack-sm">
              <span className="field-label">事后复盘（可选）</span>
              <div className="choice-group two-col">
                <button
                  type="button"
                  className={`choice-btn ${urgency === "false_alarm" ? "selected" : ""}`}
                  onClick={() =>
                    setUrgency(urgency === "false_alarm" ? undefined : "false_alarm")
                  }
                >
                  <span className="choice-title">虚惊一场</span>
                </button>
                <button
                  type="button"
                  className={`choice-btn ${urgency === "urgent" ? "selected" : ""}`}
                  onClick={() => setUrgency(urgency === "urgent" ? undefined : "urgent")}
                >
                  <span className="choice-title">真·十万火急</span>
                </button>
              </div>
            </div>
          )}

          <div style={{ display: "flex", gap: 10 }}>
            <button type="button" className="btn-cta" onClick={handleSubmitCheckin}>
              {editingExisting ? "更新记录" : "保存记录"}
            </button>
            <button type="button" className="btn-secondary" onClick={() => setShowForm(false)}>
              取消
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
