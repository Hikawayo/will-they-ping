import { describe, expect, it } from "vitest";
import {
  calculateAntiAnxietyStats,
  calculatePrediction,
  getEffectiveTodayStr,
  getStatusLabel,
} from "./algorithm";
import type { DailyRecord } from "./types";

describe("will-they-ping probability algorithm", () => {
  it("treats 00:00-03:59 as the previous calendar day and rolls over at 04:00", () => {
    expect(getEffectiveTodayStr(new Date(2026, 11, 10, 0, 10, 0))).toBe("2026-12-09");
    expect(getEffectiveTodayStr(new Date(2026, 11, 10, 3, 59, 59))).toBe("2026-12-09");
    expect(getEffectiveTodayStr(new Date(2026, 11, 10, 4, 0, 0))).toBe("2026-12-10");
    expect(getEffectiveTodayStr(new Date(2026, 11, 10, 23, 59, 0))).toBe("2026-12-10");
    // Year boundary
    expect(getEffectiveTodayStr(new Date(2027, 0, 1, 2, 30, 0))).toBe("2026-12-31");
  });

  it("matches initial prior state (0 records) on normal vs fixed on-time day", () => {
    // 2026-12-07 is Monday (weekday 1)
    const normal = calculatePrediction(
      [],
      { fixedOnTimeEnabled: true, fixedOnTimeDays: [3, 5] },
      "2026-12-07"
    );
    expect(normal.tonightPercent).toBe(15);
    expect(normal.isTodayFixedOnTimeDay).toBe(false);

    // 2026-12-09 is Wednesday (weekday 3)
    const fixedDay = calculatePrediction(
      [],
      { fixedOnTimeEnabled: true, fixedOnTimeDays: [3, 5] },
      "2026-12-09"
    );
    expect(fixedDay.tonightPercent).toBe(9.8);
    expect(fixedDay.isTodayFixedOnTimeDay).toBe(true);
  });

  it("drops rapidly to ~4.6% after 5 consecutive safe on-time workdays", () => {
    const records: DailyRecord[] = [
      { date: "2026-12-07", overtime: "on_time", pingLevel: 0 },
      { date: "2026-12-06", overtime: "on_time", pingLevel: 0 },
      { date: "2026-12-05", overtime: "on_time", pingLevel: 0 },
      { date: "2026-12-04", overtime: "on_time", pingLevel: 0 },
      { date: "2026-12-03", overtime: "on_time", pingLevel: 0 },
    ];
    const res = calculatePrediction(
      records,
      { fixedOnTimeEnabled: false, fixedOnTimeDays: [] },
      "2026-12-07"
    );
    expect(res.tonightPercent).toBeCloseTo(4.6, 1);
    expect(res.statusLabel).toBe("安心开黑");
  });

  it("jumps to ~18% on a normal workday phone call after a calm streak", () => {
    const records: DailyRecord[] = [
      { date: "2026-12-07", overtime: "on_time", pingLevel: 2 },
      { date: "2026-12-06", overtime: "on_time", pingLevel: 0 },
      { date: "2026-12-05", overtime: "on_time", pingLevel: 0 },
      { date: "2026-12-04", overtime: "on_time", pingLevel: 0 },
      { date: "2026-12-03", overtime: "on_time", pingLevel: 0 },
      { date: "2026-12-02", overtime: "on_time", pingLevel: 0 },
    ];
    const res = calculatePrediction(
      records,
      { fixedOnTimeEnabled: false, fixedOnTimeDays: [] },
      "2026-12-07"
    );
    expect(res.tonightPercent).toBeGreaterThanOrEqual(17);
    expect(res.tonightPercent).toBeLessThanOrEqual(19.5);
  });

  it("spikes above 24% when a fixed on-time day is broken by a phone call", () => {
    // 2026-12-09 is Wednesday (weekday 3)
    const records: DailyRecord[] = [
      { date: "2026-12-09", overtime: "on_time", pingLevel: 2 },
      { date: "2026-12-08", overtime: "on_time", pingLevel: 0 },
      { date: "2026-12-07", overtime: "on_time", pingLevel: 0 },
      { date: "2026-12-04", overtime: "on_time", pingLevel: 0 },
      { date: "2026-12-03", overtime: "on_time", pingLevel: 0 },
    ];
    // Evaluate on Thursday (normal day) after Wednesday's disruption
    const res = calculatePrediction(
      records,
      { fixedOnTimeEnabled: true, fixedOnTimeDays: [3, 5] },
      "2026-12-10"
    );
    expect(res.tonightPercent).toBeGreaterThanOrEqual(24);
  });

  it("keeps main probability unchanged by false-alarm tags and derives urgentPercent", () => {
    const baseRecords: DailyRecord[] = [
      { date: "2026-12-07", overtime: "on_time", pingLevel: 1, urgency: "false_alarm" },
      { date: "2026-12-06", overtime: "on_time", pingLevel: 1, urgency: "false_alarm" },
      { date: "2026-12-05", overtime: "on_time", pingLevel: 1, urgency: "false_alarm" },
      { date: "2026-12-04", overtime: "on_time", pingLevel: 2, urgency: "urgent" },
    ];
    const untagged = baseRecords.map(({ urgency: _u, ...rest }) => rest);

    const r1 = calculatePrediction(
      baseRecords,
      { fixedOnTimeEnabled: false, fixedOnTimeDays: [] },
      "2026-12-07"
    );
    const r2 = calculatePrediction(
      untagged,
      { fixedOnTimeEnabled: false, fixedOnTimeDays: [] },
      "2026-12-07"
    );

    expect(r1.tonightPercent).toBe(r2.tonightPercent);
    expect(r1.historicalUrgentRate).toBe(0.25);
    expect(r1.urgentPercent).toBeCloseTo(r1.tonightPercent * 0.25, 1);
  });

  it("computes anti-anxiety stats accurately", () => {
    const records: DailyRecord[] = [
      { date: "2026-12-07", overtime: "on_time", pingLevel: 0 }, // Mon
      { date: "2026-12-04", overtime: "on_time", pingLevel: 0 }, // Fri
      { date: "2026-12-03", overtime: "voluntary", pingLevel: 0 }, // Thu (empty overtime)
      { date: "2026-12-02", overtime: "forced", pingLevel: 0 }, // Wed (empty overtime)
      { date: "2026-12-01", overtime: "on_time", pingLevel: 1 }, // Tue
    ];
    const stats = calculateAntiAnxietyStats(records);
    expect(stats.onTimeSafeStreak).toBe(2);
    expect(stats.onTimeTotalCount).toBe(3);
    expect(stats.onTimeSafeRatePercent).toBe(66.7);
    expect(stats.emptyOvertimeCount).toBe(2);
    expect(stats.weekdayRisk.find((w) => w.weekday === 2)?.pingRatePercent).toBe(100);
    expect(stats.weekdayRisk.find((w) => w.weekday === 1)?.pingRatePercent).toBe(0);
  });

  it("maps status labels at boundaries", () => {
    expect(getStatusLabel(9.9)).toBe("安心开黑");
    expect(getStatusLabel(10)).toBe("静音保平安");
    expect(getStatusLabel(30)).toBe("静音保平安");
    expect(getStatusLabel(30.1)).toBe("建议远离手机");
  });
});
