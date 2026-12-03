import { describe, expect, it } from "vitest";
import { parseRoute, routeDatasets, routeToHash } from "./router";

it("preserves planner availability bounds and rejects invalid local dates", () => {
  const route = { name: "planner", from: "2026-12-03T23:00", until: "2026-12-04T02:00", hours: 2 } as const;
  expect(parseRoute(routeToHash(route))).toMatchObject(route);
  expect(parseRoute("#/planner?from=2026-02-30T08:00&until=2026-12-03T11:00Z")).toMatchObject({ from: undefined, until: undefined });
});

describe("malformed station route", () => {
  it.each(["#/station/%", "#/station/%E0%A4%A", "#/%zz", "#/station/%FF"])(
    "keeps an invalid encoded path from crashing the app: %s", (hash) => {
      expect(() => parseRoute(hash)).not.toThrow();
      expect(parseRoute(hash).name).toBe("not-found");
    },
  );
  it("decodes a valid Unicode grid identifier", () => {
    expect(parseRoute("#/station/%E5%8F%B0%E5%8C%97")).toMatchObject({ name: "station", station: "台北" });
  });
});

describe("route data prefetch", () => {
  it("requests only the files the opened route renders", () => {
    expect(routeDatasets(parseRoute("#/"))).toEqual(["overview.json", "propagation.json"]);
    expect(routeDatasets(parseRoute("#/station/臺北網格?for=general"))).toEqual(["overview.json", "model.json"]);
    expect(routeDatasets(parseRoute("#/anomalies?id=x"))).toEqual(["anomalies.json"]);
    expect(routeDatasets(parseRoute("#/model"))).toEqual(["model.json"]);
    expect(routeDatasets(parseRoute("#/whatif"))).toEqual(["whatif.json", "overview.json"]);
    expect(routeDatasets(parseRoute("#/nowhere"))).toEqual([]);
  });
});
