import { getIsoWeekday, getPreviousDateStr } from "./algorithm";

export type DayKind = "workday" | "makeup_workday" | "weekend" | "holiday";

export interface DayInfo {
  date: string;
  isWorkday: boolean;
  kind: DayKind;
  label: string;
  weekdayLabel: string;
}

const WEEKDAY_LABELS: Record<number, string> = {
  1: "周一",
  2: "周二",
  3: "周三",
  4: "周四",
  5: "周五",
  6: "周六",
  7: "周日",
};

interface HolidayRange {
  start: string;
  end: string;
  name: string;
}

/**
 * Official Mainland China statutory holiday schedules (State Council notices):
 * - 2026: 国办发明电〔2025〕7号 (2025-11-04)
 * - 2027: 国务院办公厅关于2027年部分节假日安排的通知 (2026-11-05)
 */
const CN_HOLIDAY_RANGES: HolidayRange[] = [
  // 2026
  { start: "2026-01-01", end: "2026-01-03", name: "元旦" },
  { start: "2026-02-15", end: "2026-02-23", name: "春节" },
  { start: "2026-04-04", end: "2026-04-06", name: "清明节" },
  { start: "2026-05-01", end: "2026-05-05", name: "劳动节" },
  { start: "2026-06-19", end: "2026-06-21", name: "端午节" },
  { start: "2026-09-25", end: "2026-09-27", name: "中秋节" },
  { start: "2026-10-01", end: "2026-10-07", name: "国庆节" },
  // 2027
  { start: "2027-01-01", end: "2027-01-03", name: "元旦" },
  { start: "2027-02-05", end: "2027-02-13", name: "春节" },
  { start: "2027-04-03", end: "2027-04-05", name: "清明节" },
  { start: "2027-05-01", end: "2027-05-05", name: "劳动节" },
  { start: "2027-06-09", end: "2027-06-09", name: "端午节" },
  { start: "2027-09-15", end: "2027-09-15", name: "中秋节" },
  { start: "2027-10-01", end: "2027-10-07", name: "国庆节" },
];

const CN_MAKEUP_WORKDAYS = new Set<string>([
  // 2026
  "2026-01-04",
  "2026-02-14",
  "2026-02-28",
  "2026-05-09",
  "2026-09-20",
  "2026-10-10",
  // 2027
  "2027-01-31",
  "2027-02-14",
  "2027-05-08",
  "2027-09-26",
  "2027-10-09",
]);

function expandHolidayMap(ranges: HolidayRange[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const range of ranges) {
    let cursor = range.end;
    while (cursor >= range.start) {
      map.set(cursor, range.name);
      if (cursor === range.start) break;
      cursor = getPreviousDateStr(cursor);
    }
  }
  return map;
}

const CN_HOLIDAY_MAP = expandHolidayMap(CN_HOLIDAY_RANGES);

export function getDayInfo(dateStr: string, skipRestDays: boolean = true): DayInfo {
  const wd = getIsoWeekday(dateStr);
  const weekdayLabel = WEEKDAY_LABELS[wd] ?? "";

  if (!skipRestDays) {
    return {
      date: dateStr,
      isWorkday: true,
      kind: "workday",
      label: "工作日",
      weekdayLabel,
    };
  }

  if (CN_MAKEUP_WORKDAYS.has(dateStr)) {
    return {
      date: dateStr,
      isWorkday: true,
      kind: "makeup_workday",
      label: "调休补班",
      weekdayLabel,
    };
  }

  const holidayName = CN_HOLIDAY_MAP.get(dateStr);
  if (holidayName) {
    return {
      date: dateStr,
      isWorkday: false,
      kind: "holiday",
      label: holidayName,
      weekdayLabel,
    };
  }

  if (wd === 6 || wd === 7) {
    return {
      date: dateStr,
      isWorkday: false,
      kind: "weekend",
      label: "周末",
      weekdayLabel,
    };
  }

  return {
    date: dateStr,
    isWorkday: true,
    kind: "workday",
    label: "工作日",
    weekdayLabel,
  };
}

/**
 * Find the most recent workday strictly before todayStr.
 * Skips weekends and Mainland China statutory holidays while respecting makeup workdays.
 */
export function getPreviousWorkday(todayStr: string, skipRestDays: boolean = true): DayInfo {
  let cursor = getPreviousDateStr(todayStr);
  if (!skipRestDays) {
    return getDayInfo(cursor, false);
  }
  for (let i = 0; i < 16; i += 1) {
    const info = getDayInfo(cursor, true);
    if (info.isWorkday) {
      return info;
    }
    cursor = getPreviousDateStr(cursor);
  }
  return getDayInfo(getPreviousDateStr(todayStr), true);
}
