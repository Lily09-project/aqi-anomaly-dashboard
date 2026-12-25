import { addHours } from "../format";
import type { ForecastHistory } from "../types";

/** A made-up archive for tests only. Hours count from `start`; the range is ±15 around the forecast. */
export function forecastHistory({ count, start, stepHours = 6, truth, forecast, stations = ["甲"] }: {
  count: number;
  start: string;
  stepHours?: number;
  truth: (hour: number) => number;
  forecast: (lead: number, origin: number) => number;
  stations?: string[];
}): ForecastHistory {
  const leads = Array.from({ length: 24 }, (_, i) => i + 1);
  const origins = Array.from({ length: count }, (_, i) => i * stepHours);
  const wanted = [...new Set(origins.flatMap((origin) => leads.map((lead) => origin + lead)))].sort((a, b) => a - b);
  return {
    schema_version: 1,
    horizon_hours: 24,
    snapshots: origins.map((origin) => ({
      origin: addHours(start, origin),
      saved_at: "2026-12-25T00:00:00Z",
      stations: Object.fromEntries(stations.map((name) => {
        const p50 = leads.map((lead) => forecast(lead, origin));
        return [name, { p10: p50.map((v) => v - 15), p50, p90: p50.map((v) => v + 15) }];
      })),
    })),
    later_values: Object.fromEntries(stations.map((name) => [name, Object.fromEntries(wanted.map((hour) => [addHours(start, hour), truth(hour)]))])),
  };
}
