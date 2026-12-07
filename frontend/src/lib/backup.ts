import {
  DEFAULT_USER_CONFIG,
  type DailyRecord,
  type OvertimeStatus,
  type PingLevel,
  type UrgencyTag,
  type UserPayload,
} from "./types";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_OVERTIME: OvertimeStatus[] = ["on_time", "voluntary", "forced"];
const VALID_PING: PingLevel[] = [0, 1, 2];
const VALID_URGENCY: UrgencyTag[] = ["urgent", "false_alarm"];

export function sanitizeUserPayload(raw: unknown): UserPayload {
  if (!raw || typeof raw !== "object") {
    throw new Error("备份文件格式无效");
  }
  const obj = raw as Record<string, unknown>;
  const rawRecords = Array.isArray(obj.records) ? obj.records : [];
  const byDate = new Map<string, DailyRecord>();

  for (const item of rawRecords) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const date = typeof rec.date === "string" ? rec.date.trim() : "";
    const overtime = rec.overtime as OvertimeStatus;
    const pingLevel = rec.pingLevel as PingLevel;
    if (
      !DATE_RE.test(date) ||
      !VALID_OVERTIME.includes(overtime) ||
      !VALID_PING.includes(pingLevel)
    ) {
      continue;
    }
    const clean: DailyRecord = { date, overtime, pingLevel };
    if (pingLevel > 0 && VALID_URGENCY.includes(rec.urgency as UrgencyTag)) {
      clean.urgency = rec.urgency as UrgencyTag;
    }
    byDate.set(date, clean);
  }

  const rawCfg = (obj.config && typeof obj.config === "object"
    ? obj.config
    : {}) as Record<string, unknown>;
  const fixedDays = Array.isArray(rawCfg.fixedOnTimeDays)
    ? Array.from(
        new Set(
          rawCfg.fixedOnTimeDays
            .map(Number)
            .filter((n) => Number.isInteger(n) && n >= 1 && n <= 7)
        )
      ).sort((a, b) => a - b)
    : [];

  return {
    version: 1,
    records: Array.from(byDate.values()).sort((a, b) => b.date.localeCompare(a.date)),
    config: {
      fixedOnTimeEnabled: Boolean(rawCfg.fixedOnTimeEnabled),
      fixedOnTimeDays: fixedDays,
      dismissedFixedDayBanner: Boolean(rawCfg.dismissedFixedDayBanner),
      skipRestDays:
        typeof rawCfg.skipRestDays === "boolean"
          ? rawCfg.skipRestDays
          : DEFAULT_USER_CONFIG.skipRestDays,
      leaderboardEnabled: Boolean(rawCfg.leaderboardEnabled),
      leaderboardNickname:
        typeof rawCfg.leaderboardNickname === "string"
          ? rawCfg.leaderboardNickname.slice(0, 24)
          : DEFAULT_USER_CONFIG.leaderboardNickname,
    },
  };
}

export function exportPayloadToJsonFile(payload: UserPayload): void {
  const content = JSON.stringify(payload, null, 2);
  const blob = new Blob([content], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const stamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `will-they-ping-backup-${stamp}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
