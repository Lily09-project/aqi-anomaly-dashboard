import { taiwanLocalTimestampMs } from "./format";
import { cellId, countyCells } from "./airMap";
import type { AirMap, Overview, Provenance, QuantileHour } from "./types";

/** Somewhere the planner can compare: one of the site's own forecast locations, or a county on the CAMS grid. */
export interface Place {
  name: string;
  /** The site's own forecast has a range; the grid gives one value per hour. */
  range: boolean;
  forecast: QuantileHour[];
  /** Taiwan-local hour the values were read. */
  latest: string;
  /** Real readings age; the demonstration data does not. */
  live: boolean;
  source: string;
  /** The grid cell; two counties can share one, and then share every value. */
  cell: string | null;
}

export function stationPlaces(overview: Overview, provenance: Provenance): Place[] {
  return overview.stations.map((s) => ({
    name: s.station, range: true, forecast: s.forecast, latest: overview.latest, live: provenance.is_model_estimate === true, source: s.coordinate_source, cell: null,
  }));
}

/** Counties with at least one value; an hour without one is left out, never filled in. */
export function countyPlaces(map: AirMap): Place[] {
  const { now } = map;
  if (map.status === "unavailable" || !now) return [];
  return countyCells(map).flatMap(({ name, cell }) => {
    const forecast = map.times.flatMap((t, i) => {
      const value = cell.layers.aqi[i] ?? null;
      return value === null ? [] : [{ h: i - map.times.indexOf(now), t, p10: value, p50: value, p90: value }];
    });
    return forecast.length ? [{ name, range: false, forecast, latest: now, live: map.status === "ok", source: "CAMS 模型網格預報，一格約 45 公里", cell: cellId(cell) }] : [];
  });
}

/** The older of two readings, which is the one that limits the comparison. */
export function olderReading(a: Place, b: Place): string {
  return (taiwanLocalTimestampMs(a.latest) ?? -Infinity) <= (taiwanLocalTimestampMs(b.latest) ?? -Infinity) ? a.latest : b.latest;
}

/** Two different counties in one cell have the same forecast by construction. */
export const sameCell = (a: Place, b: Place) => a.name !== b.name && a.cell !== null && a.cell === b.cell;
