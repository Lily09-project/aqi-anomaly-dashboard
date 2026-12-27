import { SAME_AQI } from "./days";
import { nowFrame } from "./airMap";
import { formatNumber, taiwanLocalTimestampMs } from "./format";
import type { AirMap, MapCell } from "./types";

export type Verdict = "better" | "worse" | "same";
export interface VsYesterday { now: number; before: number; /** Between the figures as shown, so the sentence always adds up. */ diff: number; verdict: Verdict }

/** The grid's "now" against the same hour a day earlier; null when either value, or that hour itself, is missing. */
export function vsYesterday(map: Pick<AirMap, "times" | "now" | "cells"> & Partial<AirMap>, cell: MapCell): VsYesterday | null {
  if (!map.now) return null;
  const frame = nowFrame(map as AirMap), nowMs = taiwanLocalTimestampMs(map.now);
  const back = map.times.findIndex((t) => nowMs !== null && taiwanLocalTimestampMs(t) === nowMs - 86_400_000);
  const now = cell.layers.aqi[frame], before = cell.layers.aqi[back];
  if (now == null || before == null) return null;
  const diff = Math.round(now) - Math.round(before);
  return { now, before, diff, verdict: Math.abs(diff) < SAME_AQI ? "same" : diff < 0 ? "better" : "worse" };
}

/** "比昨天這時候好，少 12". */
export function yesterdayText({ diff, verdict }: VsYesterday): string {
  if (verdict === "same") return "和昨天這時候差不多";
  return verdict === "better" ? `比昨天這時候好，少 ${formatNumber(-diff)}` : `比昨天這時候差，多 ${formatNumber(diff)}`;
}

/** The same in a list, where the heading or the row already says "now": "比昨天少 12". */
export function yesterdayShort({ diff, verdict }: VsYesterday): string {
  return verdict === "same" ? "和昨天差不多" : `比昨天${diff < 0 ? "少" : "多"} ${formatNumber(Math.abs(diff))}`;
}

/** How many of the counties are better, worse or about the same; counties without a value are not counted. */
export function yesterdayCounts(map: AirMap): Record<Verdict, number> {
  const counts = { better: 0, worse: 0, same: 0 };
  for (const cell of map.cells) {
    const result = cell.counties.length ? vsYesterday(map, cell) : null;
    if (result) counts[result.verdict] += cell.counties.length;
  }
  return counts;
}

/** "和昨天這時候比，15 個縣市變好、3 個變差、4 個差不多。"; null when no county can be compared. */
export function countsText({ better, worse, same }: Record<Verdict, number>): string | null {
  const parts = [[better, "變好"], [worse, "變差"], [same, "差不多"]].filter(([n]) => n) as [number, string][];
  return parts.length ? `和昨天這時候比，${parts.map(([n, word], i) => `${n} 個${i ? "" : "縣市"}${word}`).join("、")}。` : null;
}
