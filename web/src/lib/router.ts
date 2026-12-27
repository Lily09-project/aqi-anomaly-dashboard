/** Hash routes keep every view shareable on a static host. */
import { taiwanLocalTimestampMs } from "./format";
import type { MapLayer } from "./types";
export type Sensitivity = "sensitive" | "general";

export type Route =
  | { name: "home" }
  | { name: "station"; station: string; sensitivity?: Sensitivity; hours?: number }
  | { name: "planner"; a?: string; b?: string; c?: string; hours?: number; threshold?: number; conservative?: boolean; from?: string; until?: string }
  | { name: "propagation"; frame?: number }
  | { name: "anomalies"; id?: string; station?: string; kind?: "local" | "regional" }
  | { name: "map"; layer?: MapLayer; time?: string; cells?: string[] }
  | { name: "days"; county?: string; day?: string }
  | { name: "commute" }
  | { name: "whatif" }
  | { name: "model" }
  | { name: "accuracy" }
  | { name: "data" }
  | { name: "not-found"; path: string };

const MAX_HOURS = 12;
export const MAX_MAP_CELLS = 4;

function localDateTime(value: string | null): string | undefined {
  return value && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) && taiwanLocalTimestampMs(value) !== null ? value : undefined;
}

/** Integer query parameter, or undefined when it is absent or malformed. */
function intParam(params: URLSearchParams, key: string): number | undefined {
  const raw = params.get(key);
  if (raw === null || !/^\d+$/.test(raw)) return undefined;
  return Number(raw);
}

export function parseRoute(hash: string): Route {
  const raw = hash.replace(/^#/, "") || "/";
  const [path = "/", query = ""] = raw.split("?");
  const params = new URLSearchParams(query);
  let parts: string[];
  try {
    parts = path.split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    return { name: "not-found", path };
  }
  const [head, second] = parts;
  switch (head) {
    case undefined:
      return { name: "home" };
    case "station": {
      if (!second) return { name: "not-found", path };
      const sensitivity = params.get("for");
      const hours = intParam(params, "hours");
      return {
        name: "station",
        station: second,
        sensitivity: sensitivity === "general" ? "general" : sensitivity === "sensitive" ? "sensitive" : undefined,
        hours: hours !== undefined && hours >= 1 && hours <= MAX_HOURS ? hours : undefined,
      };
    }
    case "planner": {
      const hours = intParam(params, "hours");
      const threshold = intParam(params, "threshold");
      return {
        name: "planner",
        conservative: params.get("rule") === "upper" ? true : undefined,
        from: localDateTime(params.get("from")),
        until: localDateTime(params.get("until")),
        a: params.get("a")?.slice(0, 80),
        b: params.get("b")?.slice(0, 80),
        ...(params.has("c") ? { c: params.get("c")?.slice(0, 80) } : {}),
        hours: hours !== undefined && hours >= 1 && hours <= MAX_HOURS ? hours : undefined,
        threshold: threshold !== undefined && threshold >= 1 && threshold <= 500 ? threshold : undefined,
      };
    }
    case "propagation": {
      return { name: "propagation", frame: intParam(params, "frame") };
    }
    case "anomalies": {
      const kind = params.get("kind");
      return {
        name: "anomalies",
        id: params.get("id") ?? undefined,
        station: params.get("station") ?? undefined,
        kind: kind === "local" || kind === "regional" ? kind : undefined,
      };
    }
    case "map": {
      const layer = params.get("layer");
      const cells = [...new Set((params.get("cells") ?? "").split("_").filter((id) => /^\d{2}\.\d,\d{3}\.\d$/.test(id)))].slice(0, MAX_MAP_CELLS);
      return {
        name: "map",
        layer: layer === "pm25" || layer === "pm10" || layer === "o3" ? layer : undefined,
        time: localDateTime(params.get("time")),
        cells: cells.length ? cells : undefined,
      };
    }
    case "days": {
      const day = params.get("day");
      return { name: "days", county: params.get("county")?.slice(0, 80), day: day && localDateTime(`${day}T00:00`) ? day : undefined };
    }
    case "commute":
      return { name: "commute" };
    case "whatif":
      return { name: "whatif" };
    case "model":
      return { name: "model" };
    case "accuracy":
      return { name: "accuracy" };
    case "data":
      return { name: "data" };
    default:
      return { name: "not-found", path };
  }
}

/** Data files a route renders, so they can be requested while its code chunk is still loading. */
export function routeDatasets(route: Route): ("overview.json" | "propagation.json" | "anomalies.json" | "whatif.json" | "model.json" | "map.json")[] {
  switch (route.name) {
    case "home":
      return ["overview.json", "propagation.json"];
    case "station":
      return ["overview.json", "model.json"];
    case "planner":
      return ["overview.json"];
    case "propagation":
      return ["overview.json", "propagation.json"];
    case "anomalies":
      return ["anomalies.json"];
    case "map":
      return ["map.json", "overview.json", "anomalies.json"];
    case "days":
    case "commute":
      return ["map.json", "overview.json"];
    case "whatif":
      return ["whatif.json", "overview.json"];
    case "model":
      return ["model.json"];
    // The page asks the manifest first, because only production deployments publish its file.
    case "accuracy":
      return [];
    case "data":
      return ["anomalies.json", "propagation.json"];
    case "not-found":
      return [];
  }
}

export function routeToHash(route: Route): string {
  const query = (entries: Record<string, string | number | undefined>) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(entries)) if (value !== undefined && value !== "") params.set(key, String(value));
    const text = params.toString();
    return text ? `?${text}` : "";
  };
  switch (route.name) {
    case "home":
      return "#/";
    case "station":
      return `#/station/${encodeURIComponent(route.station)}${query({ for: route.sensitivity, hours: route.hours })}`;
    case "planner":
      return `#/planner${query({ a: route.a, b: route.b, c: route.c, hours: route.hours, threshold: route.threshold, rule: route.conservative ? "upper" : undefined, from: route.from, until: route.until })}`;
    case "propagation":
      return `#/propagation${query({ frame: route.frame })}`;
    case "anomalies":
      return `#/anomalies${query({ id: route.id, station: route.station, kind: route.kind })}`;
    case "map":
      return `#/map${query({ layer: route.layer, time: route.time, cells: route.cells?.join("_") })}`;
    case "days":
      return `#/days${query({ county: route.county, day: route.day })}`;
    case "commute":
      return "#/commute";
    case "whatif":
      return "#/whatif";
    case "model":
      return "#/model";
    case "accuracy":
      return "#/accuracy";
    case "data":
      return "#/data";
    case "not-found":
      return `#${route.path}`;
  }
}
