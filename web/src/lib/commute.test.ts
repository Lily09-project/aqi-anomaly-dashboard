// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { aheadOf, commuteDays, commuteHeadline, legName, parseCommute, setCommute, useCommute } from "./commute";
import { taiwanLocalTimestampMs } from "./format";
import type { AirMap, MapCell } from "./types";

const times = Array.from({ length: 72 }, (_, i) => `2026-12-${27 + Math.floor(i / 24)}T${String(i % 24).padStart(2, "0")}:00`);
const cell = (county: string, longitude: number, value: (i: number) => number | null): MapCell =>
  ({ latitude: 25, longitude, counties: [county], near: county, layers: { aqi: times.map((_, i) => value(i)), pm25: [], pm10: [], o3: [] } }) as unknown as MapCell;
const at = (iso: string) => taiwanLocalTimestampMs(iso)!;
const trip = { home: "桃園市", work: "臺北市", out: 8, back: 18 };
const flat = { times, cells: [cell("桃園市", 121.2, () => 50), cell("臺北市", 121.6, (i) => 60 + (i % 24 === 18 ? 30 : 0))] } as unknown as AirMap;

describe("commuteDays", () => {
  it("reads both ends at the hour of setting out and takes the higher one", () => {
    const [today, tomorrow] = commuteDays(flat, trip, at("2026-12-27T07:30"));
    expect(today!.legs.out).toMatchObject({ t: "2026-12-27T08:00", from: { county: "桃園市", value: 50 }, to: { county: "臺北市", value: 60 }, peak: 60, past: false, better: null });
    expect(today!.legs.back).toMatchObject({ t: "2026-12-27T18:00", from: { county: "臺北市", value: 90 }, to: { county: "桃園市", value: 50 }, peak: 90 });
    expect(tomorrow!.date).toBe("2026-12-28");
  });
  it("offers the nearest clearly cleaner hour, never one that is over", () => {
    expect(commuteDays(flat, trip, at("2026-12-27T07:30"))[0]!.legs.back!.better).toEqual({ t: "2026-12-27T17:00", peak: 60, shift: -1 });
    expect(commuteDays(flat, trip, at("2026-12-27T18:20"))[0]!.legs.back!.better).toEqual({ t: "2026-12-27T19:00", peak: 60, shift: 1 });
    const slight = { ...flat, cells: [flat.cells[0]!, cell("臺北市", 121.6, (i) => (i % 24 === 18 ? 69 : 60))] };
    expect(commuteDays(slight, trip, at("2026-12-27T07:30"))[0]!.legs.back!.better).toBeNull();
  });
  it("keeps the trip of the current hour and marks earlier ones as over", () => {
    expect(commuteDays(flat, trip, at("2026-12-27T08:59"))[0]!.legs.out!.past).toBe(false);
    const [today] = commuteDays(flat, trip, at("2026-12-27T09:00"));
    expect(today!.legs.out).toMatchObject({ past: true, better: null });
    expect(aheadOf([today!]).map((leg) => leg.way)).toEqual(["back"]);
  });
  it("puts the way home after a night shift on the next day", () => {
    const [today] = commuteDays(flat, { ...trip, out: 22, back: 7 }, at("2026-12-27T12:00"));
    expect([today!.legs.out!.t, today!.legs.back!.t]).toEqual(["2026-12-27T22:00", "2026-12-28T07:00"]);
  });
  it("leaves out trips without a value and unknown counties", () => {
    const gap = { ...flat, cells: [flat.cells[0]!, cell("臺北市", 121.6, (i) => (i === 8 ? null : 60))] };
    expect(Object.keys(commuteDays(gap, trip, at("2026-12-27T07:00"))[0]!.legs)).toEqual(["back"]);
    expect(commuteDays(flat, { ...trip, work: "金門縣" }, at("2026-12-27T07:00"))).toEqual([]);
    expect(commuteDays(flat, trip, at("2027-01-20T07:00"))).toEqual([]);
  });
});

describe("commuteHeadline", () => {
  const now = at("2026-12-27T07:30");
  it("names the next trip, then the worst and best of the next few", () => {
    expect(commuteHeadline(aheadOf(commuteDays(flat, trip, now)), now)).toEqual({
      title: "今天 08:00 出門，AQI 約 60", note: "接下來 4 趟裡，今天 18:00 回家最高，約 90；今天 08:00 出門最低，約 60。",
    });
  });
  it("says so when they are all alike, when one is left, and when none is", () => {
    const legs = aheadOf(commuteDays({ ...flat, cells: [flat.cells[0]!, cell("臺北市", 121.6, () => 60)] }, trip, now));
    expect(commuteHeadline(legs, now).note).toBe("接下來 4 趟差不多，最高約 60。");
    expect(commuteHeadline(legs.slice(0, 1), now).note).toBeNull();
    expect(commuteHeadline([], now)).toEqual({ title: "接下來沒有可以看的通勤時段", note: null });
    expect(legName(legs[2]!, now)).toBe("明天 08:00 出門");
  });
});

describe("the saved commute", () => {
  afterEach(() => { act(() => setCommute(null)); vi.restoreAllMocks(); });
  it("ignores anything it cannot read", () => {
    for (const raw of [null, "", "{", "[]", "{}", JSON.stringify({ ...trip, out: 24 }), JSON.stringify({ ...trip, back: "18" }), JSON.stringify({ ...trip, home: "" }), JSON.stringify({ ...trip, work: "長".repeat(21) })]) expect(parseCommute(raw)).toBeNull();
    expect(parseCommute(JSON.stringify({ ...trip, extra: 1 }))).toEqual(trip);
  });
  it("is kept in this browser and shared by every part of the page", () => {
    const { result } = renderHook(() => useCommute());
    expect(result.current).toBeNull();
    act(() => setCommute(trip));
    expect(result.current).toEqual(trip);
    expect(JSON.parse(localStorage.getItem("taiwan-air-lab:commute")!)).toEqual(trip);
    act(() => { localStorage.setItem("taiwan-air-lab:commute", JSON.stringify({ ...trip, out: 9 })); window.dispatchEvent(new StorageEvent("storage", { key: "taiwan-air-lab:commute" })); });
    expect(result.current?.out).toBe(9);
    act(() => setCommute(null));
    expect(result.current).toBeNull();
  });
  it("lasts for the visit when the browser refuses to store it", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    const { result } = renderHook(() => useCommute());
    act(() => setCommute(trip));
    expect(result.current).toEqual(trip);
  });
});
