import type { Loader } from "./data";
import { parseRoute, routeDatasets } from "./router";

/** Longest the static first screen stays up for data that is still on its way. */
export const PATIENCE_MS = 300;

/**
 * Start the opened route's data requests before React renders anything.
 *
 * App also requests these in an effect, but that effect only runs after the first render, which on a slow
 * phone starts the requests several hundred milliseconds after the script arrived. The loader caches the
 * promise, so App's later call reuses this one and nothing is fetched twice. A failed load is dropped from
 * the cache by the loader, and useDataset retries it, so errors are intentionally not reported here.
 *
 * Resolves when the page can be drawn. theme.js asked for the overview's files before this script arrived, so they are
 * usually here already: checking them first draws the answer at once. Drawn without them, a slow phone would paint a
 * waiting page and only then read what was already there. Every other page is drawn right away.
 */
export function prefetchRoute(loader: Pick<Loader, "load">, hash: string): Promise<unknown> {
  const route = parseRoute(hash);
  const names = route.name === "home" ? ([...routeDatasets(route), "provenance.json"] as const) : routeDatasets(route);
  const loads = names.map((name) => loader.load(name).catch(() => undefined));
  if (route.name !== "home") return Promise.resolve();
  return Promise.race([Promise.all(loads), new Promise((resolve) => setTimeout(resolve, PATIENCE_MS))]);
}
