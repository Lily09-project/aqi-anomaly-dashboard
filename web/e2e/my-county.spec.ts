import type { AirMap } from "../src/lib/types";
import { expect, expectAccessible, fetchJson, openRoute, test } from "./fixtures";

const HOUR = 3_600_000;
const clock = (iso: string) => new Date(iso + ":00+08:00").getTime();

test("a chosen county shows its own map figures, is remembered, and can be removed", async ({ page }) => {
  await openRoute(page, "/");
  const map = await fetchJson<AirMap>(page, "map.json");
  const cell = map.cells.find((c) => c.counties.length > 0)!;
  const county = cell.counties[0]!;
  const now = map.times.indexOf(map.now!);
  // Half an hour after the snapshot, whatever day the test runs on.
  await page.clock.setFixedTime(clock(map.now!) + HOUR / 2);
  await page.reload();

  const section = page.locator(".my-county");
  const pick = section.getByRole("combobox", { name: "你的縣市" });
  await expect(pick.locator("option")).toHaveCount(map.cells.flatMap((c) => c.counties).length + 1);
  await expect(section.getByTestId("county-answer")).toHaveCount(0);
  await pick.selectOption(county);

  const answer = section.getByTestId("county-answer");
  await expect(answer).toContainText(`${county}現在 AQI ${Math.round(cell.layers.aqi[now]!)}`);
  const future = cell.layers.aqi.slice(now + 1);
  await expect(section.locator(".strip .cell")).toHaveCount(future.length);
  const peak = Math.max(...future.filter((v): v is number => v !== null));
  if (peak > cell.layers.aqi[now]!) await expect(answer).toContainText(`約 ${Math.round(peak)}`);
  else await expect(answer).toContainText("都不會更高");
  await expect(section).toContainText("CAMS 模型");
  await expectAccessible(page);

  await page.reload();
  await expect(answer).toContainText(county);
  await section.getByRole("link", { name: "在地圖上看" }).click();
  await expect(page).toHaveURL(/#\/map\?/);
  await expect(page.locator("main")).toContainText(county);

  await openRoute(page, "/");
  await pick.selectOption("");
  await expect(answer).toHaveCount(0);
  await page.reload();
  await expect(pick).toHaveValue("");
});

test("a county from an old snapshot is labelled as old instead of shown as current", async ({ page }) => {
  await openRoute(page, "/");
  const map = await fetchJson<AirMap>(page, "map.json");
  const county = map.cells.find((c) => c.counties.length > 0)!.counties[0]!;
  await page.clock.setFixedTime(clock(map.now!) + 25 * HOUR);
  await page.reload();
  const section = page.locator(".my-county");
  await section.getByRole("combobox").selectOption(county);
  await expect(section.getByTestId("county-answer")).toContainText("資料已超過一天，不顯示預報");
  await expect(section.locator(".strip")).toHaveCount(0);
});

test("the overview still works when the map file cannot be read", async ({ page, watch }) => {
  await page.route("**/data/map.json*", (route) => route.fulfill({ status: 404, body: "" }));
  await openRoute(page, "/");
  await expect(page.locator(".my-county")).toHaveCount(0);
  await expect(page.locator(".station-card").first()).toBeVisible();
  // The refused file is the point of this test; anything else still fails it.
  watch.errors.splice(0, watch.errors.length, ...watch.errors.filter((e) => !/map\.json|status of 404/.test(e)));
});
