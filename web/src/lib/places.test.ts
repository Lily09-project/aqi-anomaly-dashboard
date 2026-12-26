import { describe, expect, it } from "vitest";
import { countyPlaces, olderReading, sameCell, stationPlaces } from "./places";
import { sharedWindows } from "./sharedWindows";
import type { AirMap, Overview, Provenance } from "./types";

const hour = (h: number) => `2026-10-21T${String(h).padStart(2, "0")}:00`;
const layers = (aqi: (number | null)[]) => ({ aqi, pm25: aqi, pm10: aqi, o3: aqi });
const map: AirMap = {
  status: "ok", cell_degrees: 0.4, now: hour(1), times: [0, 1, 2, 3].map(hour), units: { aqi: "", pm25: "", pm10: "", o3: "" },
  cells: [
    { latitude: 25, longitude: 121.4, counties: ["臺北市", "基隆市"], near: "臺北市", layers: layers([40, 50, null, 60]) },
    { latitude: 22.6, longitude: 120.4, counties: ["高雄市"], near: "高雄市", layers: layers([90, 80, 70, 55]) },
    { latitude: 23.8, longitude: 121, counties: [], near: "南投縣", layers: layers([1, 1, 1, 1]) },
    { latitude: 24, longitude: 118.4, counties: ["金門縣"], near: "金門縣", layers: layers([null, null, null, null]) },
  ],
};
const at = Date.parse("2026-10-21T00:30:00+08:00");
const place = (name: string) => countyPlaces(map).find((p) => p.name === name)!;

describe("countyPlaces", () => {
  it("lists each county once, without cells that have no county or no value", () => {
    expect(countyPlaces(map).map((p) => p.name).sort()).toEqual(["臺北市", "基隆市", "高雄市"].sort());
    expect(countyPlaces({ ...map, status: "unavailable" })).toEqual([]);
    expect(countyPlaces({ ...map, now: null })).toEqual([]);
  });

  it("keeps a missing hour missing, so no window can cross it", () => {
    const taipei = place("臺北市");
    expect(taipei.forecast.map((h) => [h.h, h.t, h.p50])).toEqual([[-1, hour(0), 40], [0, hour(1), 50], [2, hour(3), 60]]);
    const windows = (hours: number) => sharedWindows(taipei.forecast, place("高雄市").forecast, hours, 100, at);
    expect(windows(1).map((w) => w.highest)).toEqual([80, 60]);
    expect(windows(2)).toEqual([]);
  });

  it("knows that two counties of one cell are one forecast", () => {
    expect(sameCell(place("臺北市"), place("基隆市"))).toBe(true);
    expect(sameCell(place("臺北市"), place("高雄市"))).toBe(false);
    expect(sameCell(place("臺北市"), place("臺北市"))).toBe(false);
  });
});

describe("stationPlaces", () => {
  const overview = { latest: hour(3), stations: [{ station: "臺北網格", coordinate_source: "test", forecast: [] }] } as unknown as Overview;
  const [station] = stationPlaces(overview, { is_model_estimate: true } as Provenance);

  it("has a range and never counts as the same cell as a county", () => {
    expect(station).toMatchObject({ name: "臺北網格", range: true, live: true, cell: null });
    expect(sameCell(station!, place("臺北市"))).toBe(false);
  });

  it("dates a comparison by its older reading", () => {
    expect(olderReading(station!, place("臺北市"))).toBe(hour(1));
    expect(olderReading(place("臺北市"), station!)).toBe(hour(1));
  });
});
