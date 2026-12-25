import { addHours, taiwanLocalTimestampMs } from "./format";
import type { ForecastHistory } from "./types";

/** Below either of these the page shows figures but draws no conclusion. */
export const MIN_FORECASTS = 28;
export const MIN_DAYS = 7;
export const LEADS = [[1, 6], [7, 12], [13, 24]] as const;

export interface Score {
  pairs: number;
  /** Mean absolute error of the published median forecast, over every pair. */
  mae: number | null;
  /** Share of later values inside the published P10–P90 range. */
  coverage: number | null;
  /** Pairs whose starting hour also has a value, so "nothing changes" can be scored on the same hours. */
  compared: number;
  comparedMae: number | null;
  persistenceMae: number | null;
}

export interface LeadScore extends Score {
  from: number;
  to: number;
}

export interface Accuracy {
  saved: number;
  /** Forecasts with at least one hour that can be checked, and the calendar days they were made on. */
  checked: number;
  days: number;
  ready: boolean;
  total: Score;
  leads: LeadScore[];
  stations: ({ station: string } & Score)[];
}

interface Pair {
  station: string;
  lead: number;
  error: number;
  inside: boolean;
  persistence: number | null;
}

function score(pairs: readonly Pair[]): Score {
  const mean = (values: number[]) => (values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null);
  const compared = pairs.filter((pair) => pair.persistence !== null);
  return {
    pairs: pairs.length,
    mae: mean(pairs.map((pair) => pair.error)),
    coverage: mean(pairs.map((pair) => Number(pair.inside))),
    compared: compared.length,
    comparedMae: mean(compared.map((pair) => pair.error)),
    persistenceMae: mean(compared.map((pair) => pair.persistence!)),
  };
}

const known = (history: ForecastHistory, station: string, hour: string, nowMs: number): number | null => {
  const value = history.later_values[station]?.[hour];
  const at = taiwanLocalTimestampMs(hour);
  return value === undefined || !Number.isFinite(value) || at === null || at > nowMs ? null : value;
};

/**
 * Compare each saved forecast with the value the same source later gave for that hour. Hours still
 * ahead, or that the source never reported, are left out; nothing is interpolated.
 */
export function scoreForecasts(history: ForecastHistory, nowMs: number): Accuracy {
  const pairs: Pair[] = [];
  const checked = new Set<string>();
  for (const { origin, stations } of history.snapshots) {
    for (const [station, { p10, p50, p90 }] of Object.entries(stations)) {
      const start = known(history, station, origin, nowMs);
      p50.forEach((median, i) => {
        const actual = known(history, station, addHours(origin, i + 1), nowMs);
        if (actual === null) return;
        checked.add(origin);
        pairs.push({
          station, lead: i + 1, error: Math.abs(median - actual),
          inside: actual >= p10[i]! && actual <= p90[i]!,
          persistence: start === null ? null : Math.abs(start - actual),
        });
      });
    }
  }
  const days = new Set([...checked].map((origin) => origin.slice(0, 10))).size;
  return {
    saved: history.snapshots.length,
    checked: checked.size,
    days,
    ready: checked.size >= MIN_FORECASTS && days >= MIN_DAYS,
    total: score(pairs),
    leads: LEADS.map(([from, to]) => ({ from, to, ...score(pairs.filter((pair) => pair.lead >= from && pair.lead <= to)) })),
    stations: [...new Set(pairs.map((pair) => pair.station))].map((station) => ({ station, ...score(pairs.filter((pair) => pair.station === station)) })),
  };
}

export const beatsPersistence = (s: Score): boolean | null =>
  s.comparedMae === null || s.persistenceMae === null ? null : s.comparedMae < s.persistenceMae;

const leadText = ({ from, to }: Pick<LeadScore, "from" | "to">) => `${from}–${to} 小時`;

/** The page's one-sentence answer. Before enough forecasts exist it says so and nothing else. */
export function accuracyHeadline(a: Accuracy): string {
  if (!a.ready) return `還在累積，目前 ${a.saved} 份、${a.total.pairs} 筆可對照，還不能下結論`;
  const wins = a.leads.filter((lead) => beatsPersistence(lead) === true);
  const losses = a.leads.filter((lead) => beatsPersistence(lead) === false);
  if (!wins.length && !losses.length) return "沒有可以和「維持現狀」比較的時段";
  if (wins.length === a.leads.length) return "預報比「維持現狀」準，24 小時內都是";
  if (losses.length === a.leads.length) return "預報沒有比「維持現狀」準";
  // Leads without a comparison are left out of the sentence instead of being counted on either side.
  if (!wins.length) return `提前 ${losses.map(leadText).join("、")}的預報沒有比「維持現狀」準`;
  return `提前 ${wins.map(leadText).join("、")}比「維持現狀」準${losses.length ? `，${losses.map(leadText).join("、")}沒有` : ""}`;
}

export interface Example {
  origin: string;
  times: string[];
  p10: number[];
  p50: number[];
  p90: number[];
  later: (number | null)[];
}

/** The newest forecast of one location with the most hours that can already be checked. */
export function latestExample(history: ForecastHistory, station: string, nowMs: number): Example | null {
  let best: { example: Example; matched: number } | null = null;
  for (const snapshot of [...history.snapshots].reverse()) {
    const bands = snapshot.stations[station];
    if (!bands) continue;
    const times = bands.p50.map((_, i) => addHours(snapshot.origin, i + 1));
    const later = times.map((t) => known(history, station, t, nowMs));
    const matched = later.filter((v) => v !== null).length;
    if (matched > (best?.matched ?? 0)) best = { matched, example: { origin: snapshot.origin, times, ...bands, later } };
  }
  return best?.example ?? null;
}
