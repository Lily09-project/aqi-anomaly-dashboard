// @vitest-environment jsdom
import { expect, it } from "vitest";
import { includeLocation, rankWindows, sharedHours, sharedWindows, windowEnd, windowRuns } from "./sharedWindows";

const hour = (t: string, p50 = 35) => ({ h: 1, t, p10: 10, p50, p90: 65 });
const a = [hour("2026-11-14T23:00:00+08:00"), hour("2026-11-15T00:00:00+08:00"), hour("2026-11-15T02:00:00+08:00")];
const now = Date.parse(a[0]!.t);
it("aligns equivalent instants across midnight and reports an upper bound above the threshold", () => {
  const b = [hour("2026-11-14T15:00:00Z"), hour("2026-11-14T16:00:00Z")];
  expect(sharedWindows(a, b, 2, 50, now).map((x) => [x.rows.length, x.highest, x.upper])).toEqual([[2, 35, 65]]);
  expect(sharedWindows(a, b, 2, 50, now + 1)).toEqual([]);
});
it("rejects gaps, absent intersections and points above the threshold", () => {
  expect(sharedWindows(a, [a[0]!, a[2]!], 2, 50, now)).toEqual([]);
  expect(sharedWindows(a, [], 1, 50, now)).toEqual([]);
  expect(sharedWindows(a, a, 1, 30, now)).toEqual([]);
  expect(sharedWindows(a, a, 1, 35, now)).toHaveLength(3);
});

it("requires both upper bounds to meet the threshold when requested", () => {
  expect(sharedWindows(a, a, 2, 50, now, true)).toEqual([]);
  expect(sharedWindows(a, a, 2, 65, now, true)).toHaveLength(1);
});

it("lists the shared future hours and merges overlapping windows into shaded runs", () => {
  const day = [0, 1, 2, 3, 4, 5].map((h) => hour(`2026-11-15T0${h}:00:00+08:00`, h === 3 ? 60 : 35));
  const start = Date.parse(day[0]!.t);
  const hours = sharedHours(day, day, start);
  expect(hours).toHaveLength(6);
  const windows = sharedWindows(day, day, 2, 50, start);
  // 00–02 and 01–03 overlap; 03:00 is above the threshold; 04–06 stands alone.
  expect(windows.map((w) => w.rows[0]!.time)).toEqual([0, 1, 4].map((h) => start + h * 3_600_000));
  expect(windowRuns(hours, windows)).toEqual([[0, 2], [4, 5]]);
  expect(windowEnd(windows[0]!)).toBe(start + 2 * 3_600_000);
  expect(windowRuns(hours, [])).toEqual([]);
  expect(sharedHours(day, day, Number.NaN)).toEqual([]);
});

it("distinguishes point and upper rankings and preserves chronological input", () => {
  const forecast = a.map((row, i) => ({ ...row, p50: i ? 25 : 32, p90: i ? 65 : 40 }));
  const windows = sharedWindows(forecast, forecast, 1, 65, now);
  expect(rankWindows(windows)).toEqual([windows[1], windows[2], windows[0]]);
  expect(rankWindows(windows, true)[0]?.highest).toBe(32);
  expect(windows[0]?.rows[0]?.time).toBe(now);
  expect(rankWindows([])).toEqual([]);
});

it("agrees with a brute-force search on 300 random forecasts with gaps and bad rows", () => {
  let state = 20261224;
  // Park–Miller generator: seeded, so a failure repeats.
  const draw = () => (state = (state * 48271) % 2147483647) / 2147483647;
  const base = Date.parse("2026-12-24T00:00:00+08:00");
  const HOUR = 3_600_000;
  const forecast = () => Array.from({ length: 30 }, (_, i) => i).filter(() => draw() > 0.12).map((i) => {
    const p10 = draw() * 60, p50 = p10 + draw() * 60;
    // About one row in twenty has a lower bound above its median and must be ignored.
    return { h: i + 1, t: new Date(base + i * HOUR).toISOString(), p10: draw() < 0.05 ? p50 + 1 : p10, p50, p90: p50 + 1 + draw() * 60 };
  });
  let found = 0;
  for (let run = 0; run < 300; run += 1) {
    const left = forecast(), right = forecast();
    const hours = 1 + Math.floor(draw() * 5), threshold = 40 + Math.floor(draw() * 120), conservative = draw() < 0.5;
    const start = base + Math.floor(draw() * 12) * HOUR + Math.floor(draw() * 2);
    const at = (rows: typeof left, time: number) => rows.find((r) => Date.parse(r.t) === time && r.p10 <= r.p50);
    const expected: number[] = [];
    for (let i = 0; i < 30; i += 1) {
      const times = Array.from({ length: hours }, (_, k) => base + (i + k) * HOUR);
      const good = times.every((time) => time >= start && [left, right].every((rows) => {
        const row = at(rows, time);
        return row !== undefined && (conservative ? row.p90 : row.p50) <= threshold;
      }));
      if (good) expected.push(times[0]!);
    }
    const windows = sharedWindows(left, right, hours, threshold, start, conservative);
    expect(windows.map((w) => w.rows[0]!.time)).toEqual(expected);
    const ranked = rankWindows(windows, conservative).map((w) => (conservative ? w.upper : w.highest));
    expect(ranked).toEqual([...ranked].sort((x, y) => x - y));
    found += expected.length;
  }
  expect(found).toBeGreaterThan(100);
});

it("requires the entire third forecast window and filters by its own upper bound", () => {
  const pair = sharedWindows(a, a, 2, 65, now);
  expect(includeLocation(pair, a.slice(0, 1), 65, now, false)).toEqual([]);
  expect(includeLocation(pair, a, 40, now, false)[0]?.peak).toBe(35);
  expect(includeLocation(pair, a, 40, now, true)).toEqual([]);
  expect(includeLocation(pair, a, 65, now, true)[0]?.peak).toBe(65);
});
