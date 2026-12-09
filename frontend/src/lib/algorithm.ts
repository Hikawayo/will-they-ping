import type { DailyRecord, PingLevel, UserConfig } from "./types";

const PRIOR_NUMERATOR = 0.3;
const PRIOR_DENOMINATOR = 2.0;
const TIME_DECAY_BASE = 0.95;
const FIXED_DAY_TODAY_MULTIPLIER = 0.65;
const MIN_PROB = 0.01;
const MAX_PROB = 0.99;

/** Local hour (0-23) when a new tracking day begins. Before 04:00 counts as the previous day. */
export const DAY_CUTOFF_HOUR = 4;

export interface PredictionResult {
  /** Base probability before today's fixed-on-time-day adjustment (0..1) */
  baseProbability: number;
  /** Final tonight probability percentage clamped to [1, 99], 1 decimal place */
  tonightPercent: number;
  /** Whether today is configured as a fixed on-time day */
  isTodayFixedOnTimeDay: boolean;
  /** Historical urgent ratio among tagged ping records (0..1), null if none tagged */
  historicalUrgentRate: number | null;
  /** True urgent probability percentage (tonightPercent * historicalUrgentRate), null if untagged */
  urgentPercent: number | null;
  /** Count of tagged ping records */
  taggedPingCount: number;
  /** Status label for leaderboard/summary */
  statusLabel: string;
}

export interface WeekdayRiskItem {
  /** 1 = Mon .. 5 = Fri */
  weekday: number;
  label: string;
  sampleCount: number;
  pingCount: number;
  pingRatePercent: number | null;
}

export interface AntiAnxietyStats {
  /** Consecutive recent records with on_time + pingLevel 0 */
  onTimeSafeStreak: number;
  /** Total historical records with on_time */
  onTimeTotalCount: number;
  /** Percentage of on_time records with pingLevel 0 (null if no on_time records) */
  onTimeSafeRatePercent: number | null;
  /** Count of overtime (voluntary or forced) records with pingLevel 0 */
  emptyOvertimeCount: number;
  /** Mon-Fri historical ping rate */
  weekdayRisk: WeekdayRiskItem[];
  /** Total records count */
  totalRecords: number;
}

/**
 * Format a Date object into local YYYY-MM-DD.
 */
export function formatLocalDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Effective business date string (local YYYY-MM-DD) with a daily rollover cutoff hour.
 * Before `cutoffHour` (default 04:00), timestamps are treated as the previous calendar day
 * so late-night check-ins after midnight don't accidentally log onto the next day.
 */
export function getEffectiveTodayStr(
  now: Date = new Date(),
  cutoffHour: number = DAY_CUTOFF_HOUR
): string {
  const shifted = new Date(now.getTime() - cutoffHour * 3_600_000);
  return formatLocalDate(shifted);
}

/**
 * Parse YYYY-MM-DD as UTC midnight timestamp for deterministic day-delta math.
 */
export function parseDateToUtcMs(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

/**
 * ISO weekday: 1 (Mon) .. 7 (Sun).
 */
export function getIsoWeekday(dateStr: string): number {
  const day = new Date(parseDateToUtcMs(dateStr)).getUTCDay();
  return day === 0 ? 7 : day;
}

export function getPreviousDateStr(todayStr: string): string {
  const ms = parseDateToUtcMs(todayStr) - 86_400_000;
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function pingScore(level: PingLevel): number {
  if (level === 0) return 0;
  if (level === 1) return 0.75;
  return 1.0;
}

export function computeRecordWeight(
  record: DailyRecord,
  todayStr: string,
  config: Pick<UserConfig, "fixedOnTimeEnabled" | "fixedOnTimeDays">
): number {
  const deltaDays = Math.max(
    0,
    Math.round((parseDateToUtcMs(todayStr) - parseDateToUtcMs(record.date)) / 86_400_000)
  );
  const wTime = Math.pow(TIME_DECAY_BASE, deltaDays);

  let wOvertime = 1.0;
  if (record.overtime === "on_time") {
    wOvertime = 1.0;
  } else if (record.pingLevel > 0) {
    wOvertime = 1.2;
  } else if (record.overtime === "voluntary") {
    wOvertime = 0.4;
  } else {
    wOvertime = 0.3;
  }

  let wDay = 1.0;
  if (config.fixedOnTimeEnabled && config.fixedOnTimeDays.length > 0) {
    const weekday = getIsoWeekday(record.date);
    const isFixedDay = config.fixedOnTimeDays.includes(weekday);
    if (isFixedDay) {
      if (record.pingLevel > 0 || record.overtime === "forced") {
        wDay = 1.6;
      } else if (record.overtime === "on_time" && record.pingLevel === 0) {
        wDay = 0.35;
      }
    }
  }

  return wTime * wOvertime * wDay;
}

export function getStatusLabel(probabilityPercent: number): string {
  if (probabilityPercent < 10) return "安心开黑";
  if (probabilityPercent <= 30) return "静音保平安";
  return "建议远离手机";
}

export function formatPercent(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}%` : `${rounded.toFixed(1)}%`;
}

export function calculatePrediction(
  records: DailyRecord[],
  config: Pick<UserConfig, "fixedOnTimeEnabled" | "fixedOnTimeDays">,
  todayStr: string = getEffectiveTodayStr()
): PredictionResult {
  let weightedScoreSum = 0;
  let weightSum = 0;

  let taggedPingCount = 0;
  let urgentCount = 0;

  for (const record of records) {
    const w = computeRecordWeight(record, todayStr, config);
    const s = pingScore(record.pingLevel);
    weightedScoreSum += w * s;
    weightSum += w;

    if (record.pingLevel > 0 && record.urgency) {
      taggedPingCount += 1;
      if (record.urgency === "urgent") {
        urgentCount += 1;
      }
    }
  }

  const baseProbability = (PRIOR_NUMERATOR + weightedScoreSum) / (PRIOR_DENOMINATOR + weightSum);
  const todayWeekday = getIsoWeekday(todayStr);
  const isTodayFixedOnTimeDay =
    config.fixedOnTimeEnabled && config.fixedOnTimeDays.includes(todayWeekday);

  const adjusted = isTodayFixedOnTimeDay
    ? baseProbability * FIXED_DAY_TODAY_MULTIPLIER
    : baseProbability;
  const clamped = Math.min(MAX_PROB, Math.max(MIN_PROB, adjusted));
  const tonightPercent = Math.round(clamped * 1000) / 10;

  const historicalUrgentRate = taggedPingCount > 0 ? urgentCount / taggedPingCount : null;
  const urgentPercent =
    historicalUrgentRate !== null
      ? Math.round(tonightPercent * historicalUrgentRate * 10) / 10
      : null;

  return {
    baseProbability,
    tonightPercent,
    isTodayFixedOnTimeDay,
    historicalUrgentRate,
    urgentPercent,
    taggedPingCount,
    statusLabel: getStatusLabel(tonightPercent),
  };
}

export function calculateAntiAnxietyStats(records: DailyRecord[]): AntiAnxietyStats {
  const sortedDesc = [...records].sort((a, b) => b.date.localeCompare(a.date));

  let onTimeSafeStreak = 0;
  for (const rec of sortedDesc) {
    if (rec.overtime === "on_time" && rec.pingLevel === 0) {
      onTimeSafeStreak += 1;
    } else {
      break;
    }
  }

  let onTimeTotalCount = 0;
  let onTimeSafeCount = 0;
  let emptyOvertimeCount = 0;

  const weekdayBuckets: Record<number, { total: number; pinged: number }> = {
    1: { total: 0, pinged: 0 },
    2: { total: 0, pinged: 0 },
    3: { total: 0, pinged: 0 },
    4: { total: 0, pinged: 0 },
    5: { total: 0, pinged: 0 },
  };

  for (const rec of records) {
    if (rec.overtime === "on_time") {
      onTimeTotalCount += 1;
      if (rec.pingLevel === 0) {
        onTimeSafeCount += 1;
      }
    } else if (rec.pingLevel === 0) {
      emptyOvertimeCount += 1;
    }

    const wd = getIsoWeekday(rec.date);
    if (wd >= 1 && wd <= 5) {
      weekdayBuckets[wd].total += 1;
      if (rec.pingLevel > 0) {
        weekdayBuckets[wd].pinged += 1;
      }
    }
  }

  const labels: Record<number, string> = {
    1: "周一",
    2: "周二",
    3: "周三",
    4: "周四",
    5: "周五",
  };

  const weekdayRisk: WeekdayRiskItem[] = [1, 2, 3, 4, 5].map((wd) => {
    const bucket = weekdayBuckets[wd];
    return {
      weekday: wd,
      label: labels[wd],
      sampleCount: bucket.total,
      pingCount: bucket.pinged,
      pingRatePercent:
        bucket.total > 0 ? Math.round((bucket.pinged / bucket.total) * 1000) / 10 : null,
    };
  });

  return {
    onTimeSafeStreak,
    onTimeTotalCount,
    onTimeSafeRatePercent:
      onTimeTotalCount > 0 ? Math.round((onTimeSafeCount / onTimeTotalCount) * 1000) / 10 : null,
    emptyOvertimeCount,
    weekdayRisk,
    totalRecords: records.length,
  };
}
