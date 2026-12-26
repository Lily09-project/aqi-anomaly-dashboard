// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import html from "../index.html?raw";
import App from "./App";
import type { Loader } from "./lib/data";
import type { DataFiles, Provenance } from "./lib/types";
import { renderHome } from "./prerender";
import { HOME_TITLE, HOME_WAITING } from "./routes/Home";

const files = {
  "provenance.json": { is_simulated: true, is_model_estimate: true, range: { start: "2026-10-01T00:00:00", end: "2026-12-26T00:00:00" }, native_temporal_resolution_hours: 3, spatial_resolution_km: 45 } as unknown as Provenance,
};

it("the static overview is what the app shows while the forecast is on its way, word for word", () => {
  window.location.hash = "";
  const loader = {
    load: () => new Promise(() => undefined),
    peek: (name: keyof DataFiles) => (files as Partial<DataFiles>)[name],
    subscribe: () => () => undefined, hasDeploymentChanged: () => false,
  } as unknown as Loader;
  const live = render(<App loader={loader} />);
  const still = document.createElement("div");
  still.innerHTML = renderHome(files);
  expect(still.querySelector("h1")!.textContent).toBe(HOME_TITLE);
  expect(still.querySelector(".hero-meta")!.textContent).toBe(HOME_WAITING);
  for (const part of ["header.site-header", "main", "footer"]) {
    expect(still.querySelector(part)!.outerHTML.replace(/ tabindex="-1"/g, "")).toBe(live.container.querySelector(part)!.outerHTML.replace(/ tabindex="-1"/g, ""));
  }
});

it("index.html keeps a place for the overview", () => {
  expect(html).toMatch(/<!--home--><div class="boot" data-for="home">[\s\S]*<!--\/home-->/);
});
