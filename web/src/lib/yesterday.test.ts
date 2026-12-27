import { describe, expect, it } from "vitest";
import type { AirMap, MapCell } from "./types";
import { countsText, vsYesterday, yesterdayCounts, yesterdayShort, yesterdayText } from "./yesterday";

const times = Array.from({ length: 30 }, (_, i) => `2026-12-${26 + Math.floor(i / 24)}T${String(i % 24).padStart(2, "0")}:00`);
/** "Now" is the 25th hour, so the same hour a day earlier is the first one. */
const cell = (before: number | null, now: number | null, counties = ["臺北市"], longitude = 121.5): MapCell =>
  ({ latitude: 25, longitude, counties, near: "臺北市", layers: { aqi: times.map((_, i) => (i === 0 ? before : i === 24 ? now : 999)), pm25: [], pm10: [], o3: [] } }) as unknown as MapCell;
const map = (cells: MapCell[], patch: Partial<AirMap> = {}): AirMap => ({ times, now: times[24], cells, status: "ok", ...patch }) as unknown as AirMap;

describe("vsYesterday", () => {
  it.each([
    [80, 60, "better", "比昨天這時候好，少 20"],
    [60, 80, "worse", "比昨天這時候差，多 20"],
    [60, 64, "same", "和昨天這時候差不多"],
    [60, 65, "worse", "比昨天這時候差，多 5"],
    // Shown as 60 and 65: the sentence follows the figures on the page.
    [60.4, 64.6, "worse", "比昨天這時候差，多 5"],
  ] as const)("reads %s then %s as %s", (before, now, verdict, text) => {
    const c = cell(before, now), result = vsYesterday(map([c]), c)!;
    expect(result.verdict).toBe(verdict);
    expect(yesterdayText(result)).toBe(text);
  });
  it("says nothing when either hour is missing", () => {
    for (const c of [cell(null, 50), cell(50, null)]) expect(vsYesterday(map([c]), c)).toBeNull();
    const c = cell(50, 60);
    expect(vsYesterday(map([c], { now: null } as Partial<AirMap>), c)).toBeNull();
    // The grid starts less than a day back.
    expect(vsYesterday(map([c], { times: times.slice(1) }), c)).toBeNull();
  });
});

it("has a shorter form for lists", () => {
  const c = cell(80, 60), d = cell(60, 80), e = cell(60, 61);
  expect([c, d, e].map((one) => yesterdayShort(vsYesterday(map([one]), one)!))).toEqual(["比昨天少 20", "比昨天多 20", "和昨天差不多"]);
});

it("counts counties, not grid cells, and leaves out what cannot be compared", () => {
  const cells = [cell(80, 60, ["臺南市", "高雄市"]), cell(60, 80, ["臺中市"], 120.5), cell(60, 61, ["花蓮縣"], 121.6), cell(null, 61, ["臺東縣"], 121.1), cell(10, 90, [], 121)];
  expect(yesterdayCounts(map(cells))).toEqual({ better: 2, worse: 1, same: 1 });
  expect(countsText({ better: 2, worse: 1, same: 1 })).toBe("和昨天這時候比，2 個縣市變好、1 個變差、1 個差不多。");
  expect(countsText({ better: 0, worse: 0, same: 22 })).toBe("和昨天這時候比，22 個縣市差不多。");
  expect(countsText({ better: 0, worse: 0, same: 0 })).toBeNull();
});
