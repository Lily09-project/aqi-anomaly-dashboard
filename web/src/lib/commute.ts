import { useSyncExternalStore } from "react";
import { countyCells } from "./airMap";
import { dayName, SAME_AQI } from "./days";
import { addHours, formatClock, formatNumber, taiwanLocalIso, taiwanLocalTimestampMs } from "./format";
import type { AirMap } from "./types";

/** Where the reader lives and works, and the hours they set out. */
export interface Commute { home: string; work: string; out: number; back: number }

const KEY = "taiwan-air-lab:commute";
export const DEFAULT_HOURS = { out: 8, back: 18 } as const;
const listeners = new Set<() => void>();
/** Holds the choice for this visit only while the browser refuses to store it. */
let session: string | null = null;
let cachedRaw: string | null = null;
let cached: Commute | null = null;

const isHour = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 23;
const isName = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= 20;

/** Anything unreadable counts as not set, so an old or edited entry never breaks the page. */
export function parseCommute(raw: string | null): Commute | null {
  try {
    const value = JSON.parse(raw ?? "null") as Partial<Commute> | null;
    return value && isName(value.home) && isName(value.work) && isHour(value.out) && isHour(value.back) ? { home: value.home, work: value.work, out: value.out, back: value.back } : null;
  } catch {
    return null;
  }
}

function read(): Commute | null {
  let raw = session;
  try {
    raw = localStorage.getItem(KEY) ?? session;
  } catch {
    // The choice made during this visit still applies.
  }
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cached = parseCommute(raw);
  }
  return cached;
}

export function setCommute(commute: Commute | null): void {
  const raw = commute && JSON.stringify(commute);
  session = null;
  try {
    if (raw) localStorage.setItem(KEY, raw);
    else localStorage.removeItem(KEY);
  } catch {
    session = raw;
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY || event.key === null) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** The reader's commute; it stays in this browser and is never put in an address. */
export const useCommute = (): Commute | null => useSyncExternalStore(subscribe, read);

export interface Leg {
  way: "out" | "back";
  /** The hour of setting out. */
  t: string;
  from: { county: string; value: number };
  to: { county: string; value: number };
  /** The higher of the two ends. */
  peak: number;
  past: boolean;
  /** An hour or two earlier or later with clearly cleaner air at both ends. */
  better: { t: string; peak: number; shift: number } | null;
}
export interface CommuteDay { date: string; legs: Partial<Record<Leg["way"], Leg>> }

/** Moving a trip is only worth saying when it gains this much. */
export const WORTH_MOVING = 10;
const SHIFTS = [-1, 1, -2, 2];

/** Both trips of each day from today on, read at both ends of the way at the hour of setting out. A missing hour leaves its trip out. */
export function commuteDays(map: Pick<AirMap, "times" | "cells">, commute: Commute, nowMs: number, days = 3): CommuteDay[] {
  const cellOf = (county: string) => countyCells(map).find((c) => c.name === county)?.cell;
  const home = cellOf(commute.home), work = cellOf(commute.work);
  if (!home || !work) return [];
  const frames = new Map(map.times.map((t, i) => [t, i]));
  const hourMs = Math.floor(nowMs / 3_600_000) * 3_600_000;
  const at = (t: string, way: Leg["way"]) => {
    const i = frames.get(t);
    const a = i === undefined ? null : (way === "out" ? home : work).layers.aqi[i] ?? null, b = i === undefined ? null : (way === "out" ? work : home).layers.aqi[i] ?? null;
    return a === null || b === null ? null : { a, b, peak: Math.max(a, b) };
  };
  const leg = (date: string, way: Leg["way"]): Leg | null => {
    // Home before the hour of leaving means the next day, as after a night shift.
    const t = addHours(`${date}T00:00`, way === "out" ? commute.out : commute.back + (commute.back <= commute.out ? 24 : 0));
    const here = at(t, way);
    if (!here) return null;
    const ahead = (iso: string) => (taiwanLocalTimestampMs(iso) ?? -Infinity) >= hourMs;
    let better: Leg["better"] = null;
    if (ahead(t)) for (const shift of SHIFTS) {
      const moved = addHours(t, shift), there = ahead(moved) ? at(moved, way) : null;
      const target: number = better?.peak ?? here.peak;
      if (there && Math.round(here.peak) - Math.round(there.peak) >= WORTH_MOVING && there.peak < target) better = { t: moved, peak: there.peak, shift };
    }
    const [from, to] = way === "out" ? [commute.home, commute.work] : [commute.work, commute.home];
    return { way, t, from: { county: from, value: here.a }, to: { county: to, value: here.b }, peak: here.peak, past: !ahead(t), better };
  };
  const today = taiwanLocalIso(nowMs).slice(0, 10);
  return Array.from({ length: days }, (_, i) => addHours(`${today}T00:00`, 24 * i).slice(0, 10)).flatMap((date) => {
    const out = leg(date, "out"), back = leg(date, "back");
    return out || back ? [{ date, legs: { ...(out && { out }), ...(back && { back }) } }] : [];
  });
}

/** The trips that have not started, soonest first. */
export const aheadOf = (days: readonly CommuteDay[]): Leg[] =>
  days.flatMap((day) => [day.legs.out, day.legs.back]).filter((leg): leg is Leg => leg !== undefined && !leg.past).sort((a, b) => a.t.localeCompare(b.t));

const GO = { out: "出門", back: "回家" } as const;
/** "明天 08:00 出門". */
export const legName = (leg: Pick<Leg, "t" | "way">, nowMs: number) => `${dayName(leg.t.slice(0, 10), nowMs)} ${formatClock(leg.t)} ${GO[leg.way]}`;

/** How many trips the conclusion looks at: about two days of them. */
const NEXT_TRIPS = 4;

/** The next trip, then how the ones after it compare. */
export function commuteHeadline(ahead: readonly Leg[], nowMs: number): { title: string; note: string | null } {
  const trips = ahead.slice(0, NEXT_TRIPS), [next] = trips;
  if (!next) return { title: "接下來沒有可以看的通勤時段", note: null };
  const title = `${legName(next, nowMs)}，AQI 約 ${formatNumber(next.peak)}`;
  if (trips.length < 2) return { title, note: null };
  const best = trips.reduce((a, b) => (b.peak < a.peak ? b : a)), worst = trips.reduce((a, b) => (b.peak > a.peak ? b : a));
  return {
    title,
    note: Math.round(worst.peak) - Math.round(best.peak) < SAME_AQI
      ? `接下來 ${trips.length} 趟差不多，最高約 ${formatNumber(worst.peak)}。`
      : `接下來 ${trips.length} 趟裡，${legName(worst, nowMs)}最高，約 ${formatNumber(worst.peak)}；${legName(best, nowMs)}最低，約 ${formatNumber(best.peak)}。`,
  };
}
