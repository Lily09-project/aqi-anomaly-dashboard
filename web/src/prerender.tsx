/**
 * The home page as static HTML, made at build time by scripts/prerender.mjs from the same components and the same
 * data files the browser uses. index.html shows it until the app has loaded and verified the data, so on a slow
 * connection the page can be read and its links followed instead of waiting for the script.
 */
import { renderToStaticMarkup } from "react-dom/server";
import App from "./App";
import type { Loader } from "./lib/data";
import type { DataFiles } from "./lib/types";

/** Without the forecast: which hours are still ahead depends on when the page is opened, so the browser works that out. */
export type HomeFiles = Pick<DataFiles, "provenance.json">;

export function renderHome(files: HomeFiles): string {
  const loader: Loader = {
    load: () => new Promise(() => undefined),
    peek: (name) => (files as Partial<DataFiles>)[name],
    manifest: () => new Promise(() => undefined),
    subscribe: () => () => undefined,
    hasDeploymentChanged: () => false,
    verifiedFiles: () => [],
  };
  return renderToStaticMarkup(<App loader={loader} />);
}
