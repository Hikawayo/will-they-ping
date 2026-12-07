import { describe, expect, it } from "vitest";
import { getDayInfo, getPreviousWorkday } from "./workday";

describe("Mainland China workday & holiday detection", () => {
  it("skips weekend when computing previous workday on Monday", () => {
    // 2026-12-07 is Monday; previous workday should be Friday 2026-12-04
    const today = getDayInfo("2026-12-07", true);
    expect(today.isWorkday).toBe(true);
    expect(today.kind).toBe("workday");

    const prev = getPreviousWorkday("2026-12-07", true);
    expect(prev.date).toBe("2026-12-04");
    expect(prev.weekdayLabel).toBe("周五");
  });

  it("identifies 2026 and 2027 statutory holidays and makeup workdays", () => {
    const nationalDay = getDayInfo("2026-10-01", true);
    expect(nationalDay.isWorkday).toBe(false);
    expect(nationalDay.kind).toBe("holiday");
    expect(nationalDay.label).toBe("国庆节");

    const makeupSat = getDayInfo("2026-05-09", true);
    expect(makeupSat.isWorkday).toBe(true);
    expect(makeupSat.kind).toBe("makeup_workday");
    expect(makeupSat.label).toBe("调休补班");

    const spring2027 = getDayInfo("2027-02-05", true);
    expect(spring2027.isWorkday).toBe(false);
    expect(spring2027.label).toBe("春节");

    const makeup2027 = getDayInfo("2027-01-31", true);
    expect(makeup2027.isWorkday).toBe(true);
    expect(makeup2027.kind).toBe("makeup_workday");
  });

  it("jumps across full National Day holiday to previous workday", () => {
    // 2026-10-08 (Thu) is first day back after Oct 1-7 holiday -> prev workday is 2026-09-30
    const prev = getPreviousWorkday("2026-10-08", true);
    expect(prev.date).toBe("2026-09-30");
  });

  it("recognizes Saturday makeup workday as previous workday on Sunday", () => {
    // 2026-05-10 is Sunday after 2026-05-09 Saturday makeup workday
    const prev = getPreviousWorkday("2026-05-10", true);
    expect(prev.date).toBe("2026-05-09");
    expect(prev.kind).toBe("makeup_workday");
  });
});
