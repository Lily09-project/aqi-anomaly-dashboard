import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { Manifest, Overview } from "../src/lib/types";
import { expect, expectAccessible, fetchJson, openRoute, test } from "./fixtures";

test("兩地出門規劃 keeps settings after reload", async ({ page }) => {
  await openRoute(page, "/planner");
  await expect(page.getByRole("heading", { name: "兩地出門規劃" })).toBeVisible();
  await page.getByLabel("連續時數").selectOption("1");
  await page.getByLabel("AQI 門檻").selectOption("150");
  await page.getByLabel("判讀條件").selectOption("upper");
  await expect(page).toHaveURL(/rule=upper/);
  await page.reload();
  await expect(page.getByLabel("AQI 門檻")).toHaveValue("150");
  await expect(page.getByLabel("判讀條件")).toHaveValue("upper");
  const date = new Date("2030-01-01T00:00:00Z");
  await page.clock.setFixedTime(date);
  await page.reload();
  await expect(page.getByText(/共同預報時數不足|暫停提供共同時段/)).toBeVisible();
  await expect(page.getByRole("button", { name: "下載共同時段 CSV" })).toHaveCount(0);
});

test("the earliest time distinguishes the median result from a high upper bound", async ({ page }) => {
  const [overview, manifest] = await Promise.all([
    fetchJson<Overview>(page, "overview.json"),
    fetchJson<Manifest>(page, "manifest.json"),
  ]);
  const recent = /(?:Z|[+-]\d{2}:\d{2})$/.test(overview.latest) ? overview.latest : `${overview.latest}+08:00`;
  await page.clock.setFixedTime(new Date(recent));
  for (const station of overview.stations) {
    station.forecast = station.forecast.map((hour) => ({ ...hour, p10: 30, p50: 60, p90: 120 }));
  }
  const body = JSON.stringify(overview);
  manifest.files["overview.json"] = createHash("sha256").update(body).digest("hex");
  await page.route("**/data/manifest.json", (route) => route.fulfill({ json: manifest }));
  await page.route("**/data/overview.json", (route) => route.fulfill({ body, contentType: "application/json" }));
  await openRoute(page, "/planner?hours=1&threshold=75");
  const result = page.getByTestId("first-shared-window");
  await expect(result).toContainText("點預測（P50）不超過門檻（AQI 75）");
  await expect(result).toContainText("60.0");
  await expect(result).toContainText("120.0");
  await expect(result).toContainText("上界超過門檻");
  await page.getByLabel("判讀條件").selectOption("upper");
  await expect(page.getByText("沒有符合門檻的共同時段", { exact: true })).toBeVisible();
  await expect(result).toHaveCount(0);
});

test("兩地出門規劃 shows controls in a row, a chart of both forecasts and a compact list", async ({ page }) => {
  const overview = await fetchJson<{ latest: string; stations: { station: string }[] }>(page, "overview.json");
  const [a, b] = overview.stations.map(({ station }) => station);
  const recent = /(?:Z|[+-]\d{2}:\d{2})$/.test(overview.latest) ? overview.latest : `${overview.latest}+08:00`;
  await page.clock.install({ time: new Date(recent) });
  await openRoute(page, `/planner?${new URLSearchParams({ a: a!, b: b!, hours: "1", threshold: "500" })}`);
  await expect(page.locator(".page-head .lede")).toBeVisible();
  await expect(page.getByTestId("first-window")).toHaveText(/^\d+\/\d+ \d{2}:00–(\d+\/\d+ )?\d{2}:00$/);
  const figure = page.locator("figure.chart-frame");
  await expect(figure).toHaveCount(1);
  await expect(figure.locator("details table tbody tr")).not.toHaveCount(0);
  const list = page.getByTestId("planner-windows-table").locator("tbody tr");
  await expect(list).toHaveCount(6);
  await page.getByRole("button", { name: /顯示全部 \d+ 個時段/ }).click();
  expect(await list.count()).toBeGreaterThan(6);
  await page.getByText("查看最早時段的逐時預測").click();
  await expect(page.getByRole("region", { name: "最早時段的逐時預測" }).locator("tbody tr")).toHaveCount(1);

  if (page.viewportSize()!.width >= 900) {
    const tops = await page.locator(".planner-form select").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
    expect(new Set(tops).size, "all five controls share one row").toBe(1);
  } else if (page.viewportSize()!.width === 390) {
    const tops = await page.locator(".planner-form select").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
    expect(tops[0], "location selectors share one row").toBe(tops[1]);
    expect(tops[2], "duration and threshold share one row").toBe(tops[3]);
    expect(tops[4]).toBeGreaterThan(tops[3]!);
  }

  // Control changes replace the history entry instead of stacking one per select.
  const length = await page.evaluate(() => history.length);
  await page.getByLabel("判讀條件").selectOption("upper");
  await page.getByLabel("連續時數").selectOption("2");
  await expect(page).toHaveURL(/hours=2.*rule=upper|rule=upper.*hours=2/);
  expect(await page.evaluate(() => history.length)).toBe(length);

  // Picking B's location for A swaps the two instead of comparing a place with itself.
  await page.getByLabel("地點 A").selectOption(b!);
  await expect(page.getByLabel("地點 B")).toHaveValue(a!);
  await expectAccessible(page);

  await openRoute(page, `/planner?${new URLSearchParams({ a: a!, b: a! })}`);
  await expect(page.getByTestId("same-location")).toBeVisible();
  await expect(page.getByRole("button", { name: "下載共同時段 CSV" })).toHaveCount(0);
});

test("the earliest window downloads as a calendar event with the times shown", async ({ page }) => {
  const overview = await fetchJson<Overview>(page, "overview.json");
  const recent = /(?:Z|[+-]\d{2}:\d{2})$/.test(overview.latest) ? overview.latest : `${overview.latest}+08:00`;
  await page.clock.setFixedTime(new Date(recent));
  await openRoute(page, "/planner?hours=2&threshold=500");
  const shown = (await page.getByTestId("first-window").textContent())!;
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "加入行事曆" }).click();
  const download = await pending;
  expect(download.suggestedFilename()).toBe("aqi-window.ics");
  const file = await readFile((await download.path())!, "utf8");
  const [start, end] = ["DTSTART", "DTEND"].map((key) => {
    const [, y, mo, d, h, mi] = new RegExp(`${key}:(\\d{4})(\\d{2})(\\d{2})T(\\d{2})(\\d{2})`).exec(file)!;
    return Date.UTC(+y!, +mo! - 1, +d!, +h!, +mi!);
  });
  expect(end! - start!).toBe(2 * 3_600_000);
  expect(shown).toContain(new Date(start! + 8 * 3_600_000).toISOString().slice(11, 16));
});

test("a third place uses the same forecast range and survives a reload", async ({ page }) => {
  const data = await fetchJson<Overview>(page, "overview.json");
  const [a, b, c] = data.stations;
  expect(c).toBeDefined();
  const latest = /(?:Z|[+-]\d{2}:\d{2})$/.test(data.latest) ? data.latest : data.latest + "+08:00";
  await page.clock.setFixedTime(new Date(latest));
  const params = new URLSearchParams({ a: a!.station, b: b!.station, threshold: "500", hours: "1" });
  const mapResponse = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith("/data/map.json"));
  await openRoute(page, "/planner?" + params);
  expect(await (await mapResponse).finished()).toBeNull();
  await page.getByText("加選第三個地點").click();
  const select = page.getByLabel("地點 C");
  await select.selectOption(c!.station);
  await expect(page.getByTestId("three-place-windows")).toBeVisible();
  await page.reload();
  await expect(select).toHaveValue(c!.station);
  await expect(page.getByTestId("three-place-windows").locator("tbody tr").first()).toBeVisible();
});
