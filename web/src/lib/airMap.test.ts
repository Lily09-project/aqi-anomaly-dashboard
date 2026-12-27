import { describe, expect, it } from "vitest";
import { cellName, change, clampView, concentrationSteps, countyCells, futureHours, HOME_VIEW, inFrame, MAX_ZOOM, nowFrame, rankCells, stepOf, zoomAt } from "./airMap";
import type { MapCell } from "./types";

const cell = (latitude: number, longitude: number, aqi: (number | null)[], counties: string[] = []): MapCell => ({
  latitude, longitude, counties, near: "南投縣", layers: { aqi, pm25: aqi, pm10: aqi, o3: aqi },
});

describe("air map helpers", () => {
  it("ranks by value, keeps missing cells last and breaks ties by position", () => {
    const cells = [cell(22, 120.8, [null]), cell(24, 121.6, [40]), cell(23.2, 120, [80]), cell(22.4, 120.4, [40])];
    expect(rankCells(cells, "aqi", 0).map((r) => r.cell.latitude)).toEqual([23.2, 22.4, 24, 22]);
    expect(rankCells(cells, "aqi", 9).every((r) => r.value === null)).toBe(true);
  });

  it("puts a cell with a county seat first in a tie", () => {
    const cells = [cell(22, 120.8, [40]), cell(24, 121.6, [40], ["花蓮縣"])];
    expect(rankCells(cells, "aqi", 0)[0]?.cell.counties).toEqual(["花蓮縣"]);
  });

  it("uses round concentration steps that cover the maximum", () => {
    const steps = concentrationSteps([cell(24, 121, [3, 87, null])], "pm25");
    expect(steps).toEqual([20, 40, 60, 80, 100]);
    expect([0, 20, 20.1, 87, 100].map((v) => stepOf(v, steps))).toEqual([0, 0, 1, 4, 4]);
    expect(stepOf(null, steps)).toBeNull();
    expect(concentrationSteps([cell(24, 121, [null])], "pm25")).toEqual([]);
    expect(concentrationSteps([cell(24, 121, [0])], "pm25").at(-1)).toBeGreaterThanOrEqual(1);
  });

  it("finds the largest concentration without spreading a large grid into arguments", () => {
    const values = Array<number | null>(150_000).fill(3);
    values[0] = null;
    values[12] = NaN;
    values[values.length - 1] = 87;
    expect(concentrationSteps([cell(24, 121, values)], "pm25")).toEqual([20, 40, 60, 80, 100]);
    expect(concentrationSteps([cell(24, 121, [NaN, Infinity, null])], "pm25")).toEqual([]);
  });

  it("does not treat a missing hour as zero change", () => {
    const c = cell(24, 121, [10, null, 25]);
    expect(change(c, "aqi", 0, 2)).toBe(15);
    expect(change(c, "aqi", 0, 1)).toBeNull();
    expect(change(c, "aqi", 0, 5)).toBeNull();
  });

  it("names cells by county seat or coordinates and separates remote islands", () => {
    expect(cellName(cell(22.8, 120.4, [], ["臺南市", "高雄市"]))).toBe("臺南市、高雄市");
    expect(cellName(cell(24, 121.2, []))).toBe("近南投縣（24.0°N 121.2°E）");
    expect([inFrame(cell(23.6, 119.6, [])), inFrame(cell(24.4, 118.4, [])), inFrame(cell(26, 120, []))]).toEqual([true, false, false]);
  });

  it("finds the current hour, or the first when it is unknown", () => {
    const map = { status: "ok" as const, cell_degrees: 0.4, now: "b", times: ["a", "b"], units: { aqi: "", pm25: "", pm10: "", o3: "" }, cells: [] };
    expect(nowFrame(map)).toBe(1);
    expect(nowFrame({ ...map, now: null })).toBe(0);
  });

  it("zooms around the pointer and never leaves the frame", () => {
    const zoomed = zoomAt(HOME_VIEW, 2, 0.75, 0.5, 400, 600);
    expect(zoomed).toEqual({ k: 2, x: 150, y: 150 });
    // The map point under the pointer is unchanged: x + px * width / k.
    expect(zoomed.x + (0.75 * 400) / zoomed.k).toBeCloseTo(0.75 * 400);
    expect(zoomAt(zoomed, 0.01, 0.5, 0.5, 400, 600)).toEqual(HOME_VIEW);
    expect(zoomAt(HOME_VIEW, 99, 0.5, 0.5, 400, 600).k).toBe(MAX_ZOOM);
    expect(clampView({ k: 2, x: 999, y: -5 }, 400, 600)).toEqual({ k: 2, x: 200, y: 0 });
  });
});

describe("one county", () => {
  const shared = cell(24.4, 120.8, [50, 60, 40, null], ["臺中市", "苗栗縣"]);
  const map = { cells: [cell(24, 121.6, [40], ["花蓮縣"]), shared, cell(23.2, 120, [80])], times: ["2026-12-25T10:00", "2026-12-25T11:00", "2026-12-25T12:00", "2026-12-25T13:00"] };

  it("lists each county once with its own cell, and leaves out cells without a county seat", () => {
    const list = countyCells(map);
    expect(list.map((c) => c.name).sort()).toEqual(["花蓮縣", "臺中市", "苗栗縣"].sort());
    expect(list.filter((c) => c.cell === shared).map((c) => c.name).sort()).toEqual(["臺中市", "苗栗縣"].sort());
  });

  it("keeps only hours that have not started, and keeps a missing hour missing", () => {
    const at = Date.parse("2026-12-25T10:30:00+08:00");
    expect(futureHours(map, shared, at)).toEqual([
      { t: "2026-12-25T11:00", value: 60 }, { t: "2026-12-25T12:00", value: 40 }, { t: "2026-12-25T13:00", value: null },
    ]);
    expect(futureHours(map, shared, Date.parse("2026-12-26T00:00:00+08:00"))).toEqual([]);
  });
});
