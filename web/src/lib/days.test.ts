import { describe, expect, it } from "vitest";
import { bestDay, dateText, dayName, dayOutlooks, muchTheSame, rankCounties } from "./days";
import type { MapCell } from "./types";

const at = (iso: string) => new Date(`${iso}:00+08:00`).getTime();
const times = Array.from({ length: 58 }, (_, i) => new Date(at("2026-12-26T14:00") + i * 3_600_000 + 8 * 3_600_000).toISOString().slice(0, 16));
const cell = (aqi: (number | null)[], counties = ["臺北市"], latitude = 25.2): MapCell => ({ latitude, longitude: 121.6, near: "臺北市", counties, layers: { aqi, pm25: [], pm10: [], o3: [] } });
/** One value per calendar day; `at` overrides single hours. */
const byDay = (values: Record<string, number>, overrides: Record<string, number | null> = {}) => cell(times.map((t) => (t in overrides ? overrides[t]! : values[t.slice(0, 10)]!)));

describe("dayOutlooks", () => {
  const steady = { "2026-12-26": 70, "2026-12-27": 40, "2026-12-28": 90 };
  it("keeps only the daytime hours that are still ahead", () => {
    const days = dayOutlooks({ times }, byDay(steady), at("2026-12-26T14:30"));
    expect(days.map((d) => [d.date, d.hours.length, d.peak, d.complete])).toEqual([["2026-12-26", 7, 70, false], ["2026-12-27", 16, 40, true], ["2026-12-28", 16, 90, true]]);
    expect(days[0]!.hours[0]!.t).toBe("2026-12-26T15:00");
    expect(days[1]!.hours.at(-1)!.t).toBe("2026-12-27T21:00");
  });
  it("ignores the night, however bad it is", () => {
    expect(dayOutlooks({ times }, byDay(steady, { "2026-12-27T03:00": 300 }), at("2026-12-26T14:30"))[1]!.peak).toBe(40);
  });
  it("leaves out a day with almost nothing left, and says when hours are missing", () => {
    expect(dayOutlooks({ times }, byDay(steady), at("2026-12-26T19:30")).map((d) => d.date)).toEqual(["2026-12-27", "2026-12-28"]);
    const gap = dayOutlooks({ times }, byDay(steady, { "2026-12-27T10:00": null }), at("2026-12-26T14:30"))[1]!;
    expect(gap).toMatchObject({ complete: false, peak: 40 });
    expect(gap.best!.hours).toEqual(["2026-12-27T06:00", "2026-12-27T07:00"]);
  });
  it("finds the cleanest two hours in a row", () => {
    const day = dayOutlooks({ times }, byDay(steady, { "2026-12-28T12:00": 30, "2026-12-28T13:00": 35, "2026-12-28T18:00": 10 }), at("2026-12-26T14:30"))[2]!;
    expect(day.best).toMatchObject({ start: "2026-12-28T12:00", peak: 35 });
    expect(day.best!.end.slice(0, 16)).toBe("2026-12-28T14:00");
  });
  it("picks the lowest peak, the earlier day in a tie, and knows when the days are alike", () => {
    const pick = (a: number, b: number, c: number) => dayOutlooks({ times }, byDay({ "2026-12-26": a, "2026-12-27": b, "2026-12-28": c }), at("2026-12-26T14:30"));
    expect(bestDay(pick(70, 40, 90))!.date).toBe("2026-12-27");
    expect(bestDay(pick(50, 40, 40))!.date).toBe("2026-12-27");
    expect(bestDay([])).toBeNull();
    expect(muchTheSame(pick(60, 62, 64))).toBe(true);
    expect(muchTheSame(pick(60, 62, 65))).toBe(false);
    expect(muchTheSame(pick(60, 62, 64).slice(0, 1))).toBe(false);
  });
});

describe("day names", () => {
  it("follow the Taiwan calendar, also just before midnight", () => {
    const now = at("2026-12-26T23:59");
    expect(["2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29"].map((d) => dayName(d, now))).toEqual(["今天", "明天", "後天", "12/29（二）"]);
    expect(dateText("2026-12-27")).toBe("12/27（日）");
  });
});

describe("rankCounties", () => {
  it("goes from cleanest to worst, counts both counties of a cell and skips what has no value", () => {
    const cells = [cell([80], ["甲"], 22), cell([20.4], ["乙", "丙"], 23), cell([20.2], ["丁"], 24), cell([null], ["戊"], 25), cell([5], [], 26)];
    expect(rankCounties({ cells }, (c) => c.layers.aqi[0] ?? null).map((r) => [r.cell.counties.join("、"), r.place])).toEqual([["丁", 1], ["乙、丙", 1], ["甲", 4]]);
  });
});
