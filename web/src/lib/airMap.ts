import { taiwanLocalTimestampMs } from "./format";
import type { AirMap, MapCell, MapLayer } from "./types";

export const LAYERS: { key: MapLayer; label: string; digits: number }[] = [
  { key: "aqi", label: "AQI", digits: 0 },
  { key: "pm25", label: "PM2.5", digits: 1 },
  { key: "pm10", label: "PM10", digits: 0 },
  { key: "o3", label: "臭氧 O₃", digits: 0 },
];

/** Outlying cells sit beyond the main-island frame, so the map lists them beside it. */
export const MAP_FRAME = { west: 119.35, east: 122.25, south: 21.75, north: 25.45 };

export const cellId = (cell: Pick<MapCell, "latitude" | "longitude">) => `${cell.latitude.toFixed(1)},${cell.longitude.toFixed(1)}`;

/** Counties whose seat lies in the cell; mountain and coastal cells without one use their centre. */
export function cellName(cell: MapCell): string {
  return cell.counties.length ? cell.counties.join("、") : `近${cell.near}（${cell.latitude.toFixed(1)}°N ${cell.longitude.toFixed(1)}°E）`;
}

export const inFrame = (cell: Pick<MapCell, "latitude" | "longitude">) =>
  cell.longitude > MAP_FRAME.west && cell.longitude < MAP_FRAME.east && cell.latitude > MAP_FRAME.south && cell.latitude < MAP_FRAME.north;

/**
 * Colour steps for concentrations. Official breakpoints apply to 8- or 24-hour averages, so hourly
 * concentrations get a plain light-to-dark scale over the whole period instead of health colours.
 */
export function concentrationSteps(cells: readonly MapCell[], layer: MapLayer, count = 5): number[] {
  let top = -Infinity;
  for (const cell of cells) {
    for (const value of cell.layers[layer]) {
      if (value !== null && Number.isFinite(value) && value > top) top = value;
    }
  }
  if (top === -Infinity) return [];
  const raw = Math.max(top, 1) / count;
  const unit = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * unit).find((s) => s >= raw) ?? 10 * unit;
  return Array.from({ length: count }, (_, i) => Number((step * (i + 1)).toFixed(6)));
}

export function stepOf(value: number | null, steps: readonly number[]): number | null {
  if (value === null || !steps.length) return null;
  const index = steps.findIndex((upper) => value <= upper);
  return index < 0 ? steps.length - 1 : index;
}

/** Cells ranked by value at one hour; missing values last, and cells with a county seat first in a tie. */
export function rankCells(cells: readonly MapCell[], layer: MapLayer, frame: number) {
  return cells
    .map((cell) => ({ cell, value: cell.layers[layer][frame] ?? null }))
    .sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity) || Number(!a.cell.counties.length) - Number(!b.cell.counties.length) || cellId(a.cell).localeCompare(cellId(b.cell)));
}

/** Change between two hours, or null when either is missing. */
export function change(cell: MapCell, layer: MapLayer, from: number, to: number): number | null {
  const a = cell.layers[layer][from], b = cell.layers[layer][to];
  return a == null || b == null ? null : b - a;
}

/** Every county with its cell, in reading order; two counties can share one cell. */
export function countyCells(map: Pick<AirMap, "cells">): { name: string; cell: MapCell }[] {
  return map.cells.flatMap((cell) => cell.counties.map((name) => ({ name, cell }))).sort((a, b) => a.name.localeCompare(b.name, "zh-Hant"));
}

/** The CAMS hours of one cell that have not started yet. */
export function futureHours(map: Pick<AirMap, "times">, cell: MapCell, nowMs: number): { t: string; value: number | null }[] {
  return map.times.flatMap((t, i) => ((taiwanLocalTimestampMs(t) ?? -Infinity) >= nowMs ? [{ t, value: cell.layers.aqi[i] ?? null }] : []));
}

export const nowFrame = (map: AirMap) => Math.max(0, map.now ? map.times.indexOf(map.now) : 0);

export interface View { k: number; x: number; y: number }
export const HOME_VIEW: View = { k: 1, x: 0, y: 0 };
export const MAX_ZOOM = 6;

/** Keep the zoomed map covering its frame; x and y are the frame offset in unscaled map units. */
export function clampView(view: View, width: number, height: number): View {
  const k = Math.min(Math.max(view.k, 1), MAX_ZOOM);
  const limit = (value: number, size: number) => Math.min(Math.max(value, 0), size - size / k);
  return { k, x: limit(view.x, width), y: limit(view.y, height) };
}

/** Zoom while the map point under (px, py) stays in place; px and py are fractions of the frame. */
export function zoomAt(view: View, factor: number, px: number, py: number, width: number, height: number): View {
  const k = Math.min(Math.max(view.k * factor, 1), MAX_ZOOM);
  return clampView({ k, x: view.x + px * width * (1 / view.k - 1 / k), y: view.y + py * height * (1 / view.k - 1 / k) }, width, height);
}
