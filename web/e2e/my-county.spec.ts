import type { AirMap } from "../src/lib/types";
import { expect, expectAccessible, fetchJson, openRoute, reloadWhenIdle, test } from "./fixtures";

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
  await reloadWhenIdle(page);

  const section = page.locator(".my-county");
  const pick = section.getByRole("combobox", { name: "你的縣市" });
  await expect(pick.locator("option")).toHaveCount(map.cells.flatMap((c) => c.counties).length + 1);
  await expect(section.getByTestId("county-answer")).toHaveCount(0);
  await pick.selectOption(county);

  const answer = section.getByTestId("county-answer");
  await expect(answer).toContainText(`${county}現在 AQI ${Math.round(cell.layers.aqi[now]!)}`);
  // The grid runs further, but this section only speaks about the next day.
  const future = cell.layers.aqi.slice(now + 1, now + 25);
  await expect(section.locator(".strip .cell")).toHaveCount(future.length);
  const peak = Math.max(...future.filter((v): v is number => v !== null));
  if (peak > cell.layers.aqi[now]!) await expect(answer).toContainText(`約 ${Math.round(peak)}`);
  else await expect(answer).toContainText("都不會更高");
  await expect(section).toContainText("CAMS 模型");
  await expectAccessible(page);

  await reloadWhenIdle(page);
  await expect(answer).toContainText(county);
  await section.getByRole("link", { name: "在地圖上看" }).click();
  await expect(page).toHaveURL(/#\/map\?/);
  await expect(page.locator("main")).toContainText(county);

  await openRoute(page, "/");
  await pick.selectOption("");
  await expect(answer).toHaveCount(0);
  await reloadWhenIdle(page);
  await expect(pick).toHaveValue("");
});

test("a county from an old snapshot is labelled as old instead of shown as current", async ({ page }) => {
  await openRoute(page, "/");
  const map = await fetchJson<AirMap>(page, "map.json");
  const county = map.cells.find((c) => c.counties.length > 0)!.counties[0]!;
  await page.clock.setFixedTime(clock(map.now!) + 25 * HOUR);
  await reloadWhenIdle(page);
  const section = page.locator(".my-county");
  await section.getByRole("combobox").selectOption(county);
  await expect(section.getByTestId("county-answer")).toContainText("資料已超過一天，不顯示預報");
  await expect(section.locator(".strip")).toHaveCount(0);
  await expect(section.getByTestId("outing-answer")).toHaveCount(0);
});

test("the overview still works when the map file cannot be read", async ({ page, watch }) => {
  await page.route("**/data/map.json*", (route) => route.fulfill({ status: 404, body: "" }));
  await openRoute(page, "/");
  await expect(page.locator(".my-county")).toHaveCount(0);
  await expect(page.locator(".station-card").first()).toBeVisible();
  // The refused file is the point of this test; anything else still fails it.
  watch.errors.splice(0, watch.errors.length, ...watch.errors.filter((e) => !/map\.json|status of 404/.test(e)));
});

test("the best hours to go out follow the map's hourly values and the choices are remembered", async ({ page }) => {
  await openRoute(page, "/");
  const map = await fetchJson<AirMap>(page, "map.json");
  const { planner_thresholds: limits } = await fetchJson<{ planner_thresholds: { sensitive: number; general: number } }>(page, "overview.json");
  const cell = map.cells.find((c) => c.counties.length > 0)!;
  await page.clock.setFixedTime(clock(map.now!) + HOUR / 2);
  await reloadWhenIdle(page);
  const section = page.locator(".my-county");
  await section.getByRole("combobox").selectOption(cell.counties[0]!);
  const answer = section.getByTestId("outing-answer");

  // Independent check: the lowest achievable peak over every run of hours, counted straight from the file.
  const first = map.times.indexOf(map.now!) + 1;
  const hours = map.times.slice(first, first + 24).map((t, i) => ({ hour: Number(t.slice(11, 13)), value: cell.layers.aqi[first + i]! }));
  const lowest = (length: number, daytime: boolean) => Math.min(...hours.slice(0, hours.length - length + 1).map((_, i) => hours.slice(i, i + length))
    .filter((run) => !daytime || (run[0]!.hour >= 6 && run[0]!.hour + length <= 22)).map((run) => Math.max(...run.map((h) => h.value))));
  const matches = async (length: number, daytime: boolean, limit: number) => {
    const peak = lowest(length, daytime);
    await expect(answer).toContainText(`最高約 ${Math.round(peak)}。`);
    await expect(answer).toHaveAttribute("data-within", String(peak <= limit));
    await expect(section.locator(".cell[data-outing]")).toHaveCount(length);
  };
  await matches(2, true, limits.sensitive);
  await section.getByLabel("3 小時").check();
  await matches(3, true, limits.sensitive);
  await section.getByLabel("全天").check();
  await section.getByLabel("一般人").check();
  await matches(3, false, limits.general);
  await expectAccessible(page);

  await reloadWhenIdle(page);
  await expect(section.getByLabel("全天")).toBeChecked();
  await matches(3, false, limits.general);
});

test("three places are compared on the same hours, and each opens its own details", async ({ page }) => {
  await openRoute(page, "/");
  const map = await fetchJson<AirMap>(page, "map.json");
  const { planner_thresholds: limits } = await fetchJson<{ planner_thresholds: { sensitive: number; general: number } }>(page, "overview.json");
  const now = map.times.indexOf(map.now!);
  const cells = map.cells.filter((c) => c.counties.length > 0 && c.layers.aqi[now] !== null).slice(0, 3);
  const names = cells.map((c) => c.counties[0]!);
  await page.clock.setFixedTime(clock(map.now!) + HOUR / 2);
  await reloadWhenIdle(page);
  const section = page.locator(".my-county");
  const pick = (label: string) => section.getByRole("combobox", { name: label, exact: true });
  await pick("你的縣市").selectOption(names[0]!);
  await expect(section.getByTestId("place")).toHaveCount(0);
  await pick("第 2 個縣市").selectOption(names[1]!);
  // A county already chosen is not offered again.
  await expect(pick("第 3 個縣市").locator("option", { hasText: names[0]! })).toHaveCount(0);
  await pick("第 3 個縣市").selectOption(names[2]!);
  await expect(section.getByRole("heading", { level: 2 })).toHaveText("常去的地方");
  const places = section.getByTestId("place");
  await expect(places).toHaveCount(3);
  await expect(section.getByRole("combobox")).toHaveCount(3);

  // Independent check against the file: the figures, and which one is lowest.
  const values = cells.map((c) => c.layers.aqi[now]!);
  for (const [i, value] of values.entries()) await expect(places.nth(i).locator(".place-figure strong")).toHaveText(String(Math.round(value)));
  const answer = section.getByTestId("places-answer");
  if (Math.max(...values) - Math.min(...values) < 5) await expect(answer).toContainText("差不多");
  else await expect(answer).toContainText(`現在${names[values.indexOf(Math.min(...values))]}空氣最好，AQI ${Math.round(Math.min(...values))}`);
  expect(limits.sensitive).toBeGreaterThan(0);
  await expectAccessible(page);

  await places.nth(1).getByRole("button").click();
  await expect(section.getByTestId("county-answer")).toContainText(`${names[1]}現在 AQI`);
  await expect(section.getByTestId("outing-answer")).toBeVisible();

  await reloadWhenIdle(page);
  await expect(places).toHaveCount(3);
  // Taking the first one out moves the others up.
  await pick("你的縣市").selectOption("");
  await expect(places).toHaveCount(2);
  await expect(pick("你的縣市")).toHaveValue(names[1]!);
  await pick("第 2 個縣市").selectOption("");
  await expect(places).toHaveCount(0);
  await expect(section.getByRole("heading", { level: 2 })).toHaveText("你的縣市");
  await expect(section.locator(".county-row")).toBeVisible();
});
