import { createHash } from "node:crypto";
import { expect, fetchJson, openRoute, test } from "./fixtures";
import type { Model, Manifest } from "../src/lib/types";

test("low interval coverage stays visible inside the monitoring chart", async ({ page }) => {
  const model = await fetchJson<Model>(page, "model.json");
  const manifest = await fetchJson<Manifest>(page, "manifest.json");
  // Coverage below 60% is a legitimate monitoring result, not invalid data.
  model.horizons.forEach(h => { h.coverage = 0.4; });
  const body = JSON.stringify(model);
  manifest.files["model.json"] = createHash("sha256").update(body).digest("hex");
  await page.route("**/data/model.json", route => route.fulfill({ contentType: "application/json", body }));
  await page.route("**/data/manifest.json", route => route.fulfill({ json: manifest }));
  await openRoute(page, "/model");
  await expect(page.getByTestId("mean-coverage")).toHaveText("40.0%");
  // The bullet bar fills to the real coverage and every horizon cell is flagged as too narrow.
  const track = await page.locator(".coverage-bullet").boundingBox();
  const fill = await page.getByTestId("coverage-fill").boundingBox();
  expect(fill!.width / track!.width).toBeCloseTo(0.4, 2);
  const cells = page.locator(".coverage-cells li");
  await expect(cells).toHaveCount(model.horizons.length);
  await expect(page.locator('.coverage-cells li[data-status="too-narrow"]')).toHaveCount(model.horizons.length);
  await expect(cells.first().locator(".coverage-cell-value")).toHaveText("40");
});
