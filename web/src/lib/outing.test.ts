import { describe, expect, it } from "vitest";
import { addHours, taiwanLocalTimestampMs } from "./format";
import { bestOuting, outingTime, type OutingHour } from "./outing";
import { DEFAULT_OUTING, parseOuting } from "./outingPrefs";

const from = (start: string, values: (number | null)[]): OutingHour[] => values.map((value, i) => ({ t: addHours(start, i), value }));

describe("bestOuting", () => {
  it("picks the window whose worst hour is lowest, not the lowest single hour", () => {
    // 10:00 is the cleanest hour but sits between bad ones; 13:00–15:00 is the better two hours.
    const hours = from("2026-12-25T09:00", [120, 30, 110, 90, 60, 70, 95]);
    expect(bestOuting(hours, 2, 100, true).best).toMatchObject({ start: "2026-12-25T13:00", end: "2026-12-25T15:00", peak: 70 });
    expect(bestOuting(hours, 1, 100, true).best).toMatchObject({ start: "2026-12-25T10:00", peak: 30 });
  });

  it("prefers the earlier window when two are equally good", () => {
    const hours = from("2026-12-25T08:00", [80, 50, 50, 80, 50, 50]);
    expect(bestOuting(hours, 2, 100, true).best?.start).toBe("2026-12-25T09:00");
  });

  it("keeps daytime windows inside 6–22 and lets all-day windows cross midnight", () => {
    const hours = from("2026-12-25T20:00", [90, 88, 60, 40, 30, 35, 50, 60, 70, 70, 85, 86]);
    // 22:00–06:00 is excluded: the last daytime window ends at 22:00, the next one starts at 06:00.
    expect(bestOuting(hours, 2, 100, true).best).toMatchObject({ start: "2026-12-26T06:00", end: "2026-12-26T08:00", peak: 86 });
    const night = bestOuting(hours, 3, 100, false).best!;
    expect(night).toMatchObject({ start: "2026-12-25T23:00", end: "2026-12-26T02:00", peak: 40 });
    expect(night.hours).toEqual(["2026-12-25T23:00", "2026-12-26T00:00", "2026-12-26T01:00"]);
  });

  it("never bridges the night when the hours around it are the only daytime ones", () => {
    const hours = from("2026-12-25T21:00", [50, 10, 10, 10, 10, 10, 10, 10, 10, 60]);
    expect(bestOuting(hours, 2, 100, true).best).toBeNull();
    expect(bestOuting(hours, 1, 100, true).best?.start).toBe("2026-12-25T21:00");
  });

  it("skips windows with a missing value or a gap in time instead of filling them", () => {
    const missing = from("2026-12-25T09:00", [20, null, 20, 80, 90]);
    expect(bestOuting(missing, 2, 100, true).best).toMatchObject({ start: "2026-12-25T11:00", peak: 80 });
    const gap: OutingHour[] = [{ t: "2026-12-25T09:00", value: 10 }, { t: "2026-12-25T11:00", value: 10 }];
    expect(bestOuting(gap, 2, 100, true).best).toBeNull();
    expect(bestOuting(from("2026-12-25T09:00", [null, null]), 1, 100, true)).toEqual({ best: null, within: false });
  });

  it("still names the least bad window when none stays within the threshold", () => {
    const result = bestOuting(from("2026-12-25T09:00", [140, 130, 120, 160]), 2, 100, true);
    expect(result).toMatchObject({ within: false, best: { start: "2026-12-25T10:00", peak: 130 } });
    expect(bestOuting(from("2026-12-25T09:00", [100, 100]), 2, 100, true).within).toBe(true);
  });

  it("has nothing to say without hours, as when the snapshot has expired", () => {
    expect(bestOuting([], 2, 100, true)).toEqual({ best: null, within: false });
    expect(bestOuting(from("2026-12-25T09:00", [10]), 2, 100, true).best).toBeNull();
    expect(bestOuting(from("2026-12-25T09:00", [10]), 0, 100, true).best).toBeNull();
  });

  it("writes the time the way people say it", () => {
    const now = taiwanLocalTimestampMs("2026-12-25T20:30")!;
    const best = bestOuting(from("2026-12-26T09:00", [50, 50]), 2, 100, true).best!;
    expect(outingTime(best, now)).toBe("明天早上 09:00–11:00");
  });
});

describe("saved outing choice", () => {
  it("falls back field by field when the entry is missing, damaged or out of range", () => {
    expect(parseOuting(null)).toEqual(DEFAULT_OUTING);
    expect(parseOuting("{broken")).toEqual(DEFAULT_OUTING);
    expect(parseOuting('"text"')).toEqual(DEFAULT_OUTING);
    expect(parseOuting('{"hours":9,"group":"general","allDay":"yes"}')).toEqual({ hours: 2, group: "general", allDay: false });
    expect(parseOuting('{"hours":3,"allDay":true}')).toEqual({ hours: 3, group: "sensitive", allDay: true });
  });
});
