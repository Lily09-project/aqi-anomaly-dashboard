import { addHours, formatClock, taiwanLocalTimestampMs, whenPhrase } from "./format";

const HOUR_MS = 3_600_000;
/** Daytime runs from 6:00 up to 22:00, so the last daytime hour starts at 21:00. */
export const DAY_START = 6;
export const DAY_END = 22;

export interface OutingHour {
  t: string;
  value: number | null;
}

export interface OutingWindow {
  start: string;
  /** The moment the last hour is over. */
  end: string;
  /** Highest hourly AQI inside the window. */
  peak: number;
  hours: string[];
}

export interface Outing {
  /** Lowest-peak window; the earlier one when two are equal. Null when no complete window exists. */
  best: OutingWindow | null;
  /** Whether the best window stays at or below the threshold. */
  within: boolean;
}

const inDaytime = (iso: string) => {
  const hour = Number(iso.slice(11, 13));
  return hour >= DAY_START && hour < DAY_END;
};

/**
 * The cleanest run of consecutive hours. A window needs a reading for every hour and no gap in time;
 * a missing hour is never filled in, so it simply rules out the windows that contain it.
 */
export function bestOuting(hours: readonly OutingHour[], length: number, threshold: number, daytimeOnly: boolean): Outing {
  let best: OutingWindow | null = null;
  if (Number.isInteger(length) && length > 0) {
    for (let i = 0; i + length <= hours.length; i += 1) {
      const rows = hours.slice(i, i + length);
      const first = taiwanLocalTimestampMs(rows[0]!.t);
      const complete = first !== null && rows.every((row, k) =>
        row.value !== null && Number.isFinite(row.value) && taiwanLocalTimestampMs(row.t) === first + k * HOUR_MS && (!daytimeOnly || inDaytime(row.t)));
      if (!complete) continue;
      const peak = Math.max(...rows.map((row) => row.value!));
      if (best === null || peak < best.peak) best = { start: rows[0]!.t, end: addHours(rows.at(-1)!.t, 1), peak, hours: rows.map((row) => row.t) };
    }
  }
  return { best, within: best !== null && best.peak <= threshold };
}

/** "明天早上 09:00–11:00". */
export const outingTime = (window: OutingWindow, nowMs: number) => `${whenPhrase(window.start, nowMs)} ${formatClock(window.start)}–${formatClock(window.end)}`;

/** Lowest peaks first. An hour is offered only once. */
export function outingChoices(hours: readonly OutingHour[], length: number, threshold: number) {
  const ranked = hours.flatMap((_, i) => {
    const { best, within } = bestOuting(hours.slice(i, i + length), length, threshold, true);
    return best && within ? [best] : [];
  }).sort((a, b) => a.peak - b.peak);
  const picks: OutingWindow[] = [];
  for (const item of ranked) {
    if (!picks.some(p => p.hours.some(t => item.hours.includes(t)))) picks.push(item);
    if (picks.length === 3) break;
  }
  return picks;
}
