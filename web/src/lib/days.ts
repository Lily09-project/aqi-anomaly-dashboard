import { cellId } from "./airMap";
import { taiwanLocalTimestampMs } from "./format";
import { bestOuting, DAY_END, DAY_START, type OutingHour, type OutingWindow } from "./outing";
import type { AirMap, MapCell } from "./types";

/** Daytime hours in a full day, 6:00 up to 22:00. */
export const DAY_HOURS = DAY_END - DAY_START;
/** With fewer hours than this left, a day has nothing useful to compare. */
export const MIN_HOURS = 3;
/** Peaks closer than this are the same air: the model is not that precise. */
export const SAME_AQI = 5;

export interface DayOutlook {
  /** Taiwan date, "2026-12-27". */
  date: string;
  hours: OutingHour[];
  /** Highest hourly AQI of the daytime hours that have a value. */
  peak: number;
  /** The cleanest two hours in a row; null when a missing hour leaves none. */
  best: OutingWindow | null;
  /** All sixteen daytime hours are still ahead and have a value. */
  complete: boolean;
}

/** The daytime hours of each day that have not started yet. A missing hour is left out, never filled in. */
export function dayOutlooks(map: Pick<AirMap, "times">, cell: MapCell, nowMs: number): DayOutlook[] {
  const days = new Map<string, OutingHour[]>();
  map.times.forEach((t, i) => {
    const hour = Number(t.slice(11, 13));
    if ((taiwanLocalTimestampMs(t) ?? -Infinity) < nowMs || hour < DAY_START || hour >= DAY_END) return;
    const date = t.slice(0, 10);
    days.set(date, [...(days.get(date) ?? []), { t, value: cell.layers.aqi[i] ?? null }]);
  });
  return [...days].flatMap(([date, hours]) => {
    const values = hours.flatMap((h) => (h.value === null ? [] : [h.value]));
    if (values.length < MIN_HOURS) return [];
    return [{ date, hours, peak: Math.max(...values), best: bestOuting(hours, 2, Infinity, true).best, complete: values.length === DAY_HOURS }];
  });
}

/** The day with the lowest daytime peak; the earlier one when two are equal. */
export const bestDay = (days: readonly DayOutlook[]): DayOutlook | null =>
  days.reduce<DayOutlook | null>((best, day) => (best === null || day.peak < best.peak ? day : best), null);

/** Whether the days are too close to tell apart. */
export function muchTheSame(days: readonly DayOutlook[]): boolean {
  const peaks = days.map((d) => d.peak);
  return days.length > 1 && Math.max(...peaks) - Math.min(...peaks) < SAME_AQI;
}

const DAY_MS = 86_400_000;
const dayNumber = (ms: number) => Math.floor((ms + 8 * 3_600_000) / DAY_MS);

/** "今天", "明天", "後天", or the date itself further out. */
export function dayName(date: string, nowMs: number): string {
  const ms = taiwanLocalTimestampMs(`${date}T00:00`);
  return (ms !== null && ["今天", "明天", "後天"][dayNumber(ms) - dayNumber(nowMs)]) || dateText(date);
}

/** "12/27（日）". */
export function dateText(date: string): string {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  return `${month}/${day}（${"日一二三四五六"[new Date(Date.UTC(year, month - 1, day)).getUTCDay()]}）`;
}

export interface RankedCell { cell: MapCell; value: number; place: number }

/** Counties from cleanest to worst, one entry per grid cell. Equal rounded values share a place. */
export function rankCounties(map: Pick<AirMap, "cells">, valueOf: (cell: MapCell) => number | null): RankedCell[] {
  const sorted = map.cells.filter((cell) => cell.counties.length)
    .flatMap((cell) => { const value = valueOf(cell); return value === null ? [] : [{ cell, value }]; })
    .sort((a, b) => a.value - b.value || cellId(a.cell).localeCompare(cellId(b.cell)));
  let place = 0, seen = 0, last: number | null = null;
  return sorted.map(({ cell, value }) => {
    if (last === null || Math.round(value) !== last) place = seen + 1;
    last = Math.round(value);
    // A cell with two counties takes two places, so the count still ends at 22.
    seen += cell.counties.length;
    return { cell, value, place };
  });
}
