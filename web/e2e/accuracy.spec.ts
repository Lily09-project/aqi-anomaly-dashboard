import { createHash } from "node:crypto";
import type { Page } from "@playwright/test";
import { forecastHistory } from "../src/lib/fixtures/forecastHistory";
import type { ForecastHistory, Manifest } from "../src/lib/types";
import { expect, expectAccessible, fetchJson, openNavigation, openRoute, reloadWhenIdle, test } from "./fixtures";

const truth = (hour: number) => 60 + 20 * Math.sin(hour / 4);
const NOW = Date.parse("2027-02-01T00:00:00+08:00");

/** Publish a made-up archive the way a production deployment does: the file plus its hash in the manifest. */
async function publish(page: Page, history: ForecastHistory) {
  const manifest = await fetchJson<Manifest>(page, "manifest.json");
  const body = JSON.stringify(history);
  manifest.files["forecast-history.json"] = createHash("sha256").update(body).digest("hex");
  await page.route("**/data/forecast-history.json", (route) => route.fulfill({ contentType: "application/json", body }));
  await page.route("**/data/manifest.json", (route) => route.fulfill({ json: manifest }));
  await page.clock.setFixedTime(NOW);
}

test("a build without an archive shows an empty state and requests nothing that is missing", async ({ page }) => {
  await openRoute(page, "/model");
  await page.getByRole("link", { name: /看發布後的預報準不準/ }).click();
  await expect(page.locator("h1")).toHaveText("預報準不準？");
  await expect(page.getByTestId("accuracy-answer")).toContainText("這個版本沒有附上預報存檔");
  await expect((await openNavigation(page)).getByRole("link", { name: "預報準不準" })).toHaveAttribute("aria-current", "page");
});

for (const theme of ["light", "dark"]) test(`few forecasts stay preliminary, enough forecasts give a conclusion (${theme})`, async ({ page }) => {
  await page.addInitScript((value) => localStorage.setItem("aqi:theme", value), theme);
  const history = (count: number) => forecastHistory({ count, start: "2026-12-25T06:00", truth, forecast: (lead, origin) => truth(origin + lead) + lead / 3, stations: ["臺北網格", "臺中網格"] });
  await publish(page, history(5));
  await openRoute(page, "/accuracy");
  await expect(page.getByTestId("accuracy-answer")).toHaveText("還在累積，目前 5 份、240 筆可對照，還不能下結論。");
  await expect(page.getByTestId("accuracy-progress")).toContainText("2 / 7 天");
  await expect(page.getByText("初步數字")).toBeVisible();
  await expect(page.locator("main")).toContainText("不是測站實測");
  await expect(page.locator("figure.chart-frame details table")).toHaveCount(await page.locator("figure.chart-frame").count());
  await page.getByRole("combobox", { name: "地點" }).selectOption("臺中網格");
  await expect(page.getByText(/臺中網格在 .+ 做的預報/)).toBeVisible();
  await expectAccessible(page);

  await page.unrouteAll();
  await publish(page, history(30));
  await reloadWhenIdle(page);
  await expect(page.getByTestId("accuracy-answer")).toHaveText(/^(預報比「維持現狀」準|提前 .+比「維持現狀」準)/);
  await expect(page.getByTestId("accuracy-progress")).toHaveCount(0);
  await expect(page.getByText("初步數字")).toHaveCount(0);
  // The errors grow with lead time in this made-up archive: means of h/3 over each group.
  const cells = page.getByTestId("lead-table").locator("tbody tr td:nth-child(3)");
  await expect(cells).toHaveText(["1.17", "3.17", "6.17"]);
  await expectAccessible(page);
});

test("a damaged archive is reported instead of scored", async ({ page }) => {
  await publish(page, forecastHistory({ count: 5, start: "2026-12-25T06:00", truth, forecast: () => 60 }));
  await page.route("**/data/forecast-history.json", (route) => route.fulfill({ contentType: "application/json", body: "{}" }));
  await page.goto("./#/accuracy");
  await expect(page.getByRole("alert")).toContainText("資料完整性檢查失敗");
});
