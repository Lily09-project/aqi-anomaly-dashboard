import { futureForecast } from "./air";
import { forecastStatus } from "./forecastStatus";
import type { Overview, QuantileHour, Station } from "./types";

export const shortName = (name: string) => name.replace(/(?:測站|網格)$/, "");

export const NEXT_HOURS = 6;

export interface Outlook {
  station: Station;
  future: QuantileHour[];
  peak: QuantileHour | null;
  peakIndex: number;
  /** Future hours whose median is above the sensitive-group threshold. */
  above: number;
}

function outlookOf(station: Station, future: QuantileHour[], threshold: number): Outlook {
  let peakIndex = -1;
  future.forEach((f, i) => {
    if (peakIndex < 0 || f.p50 > (future[peakIndex]?.p50 ?? -Infinity)) peakIndex = i;
  });
  return { station, future, peak: future[peakIndex] ?? null, peakIndex, above: future.filter((f) => f.p50 > threshold).length };
}

/** What the overview shows first and what the sections below it reuse. */
export function readOverview(overview: Overview, nowMs: number, isModel: boolean) {
  const stations = [...overview.stations].sort((a, b) => (b.aqi ?? -Infinity) - (a.aqi ?? -Infinity));
  const threshold = overview.planner_thresholds.sensitive;
  const futureByStation = stations.map((station) => ({ station, future: futureForecast(station.forecast, nowMs) }));
  const status = forecastStatus(overview.latest, nowMs, isModel, Math.max(0, ...futureByStation.map(({ future }) => future.length)), NEXT_HOURS);
  const outlooks = futureByStation.map(({ station, future }) => outlookOf(station, status.stale ? [] : future, threshold));
  const worstOutlook = outlooks.reduce<Outlook | undefined>((top, o) => (o.peak && (!top?.peak || o.peak.p50 > top.peak.p50) ? o : top), undefined);
  return { stations, threshold, status, outlooks, worstOutlook, worst: stations.find((s) => s.aqi !== null) };
}

export type OverviewReading = ReturnType<typeof readOverview>;
