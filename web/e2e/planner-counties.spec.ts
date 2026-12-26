import { readFile } from "node:fs/promises";
import { countyCells } from "../src/lib/airMap";
import type { AirMap } from "../src/lib/types";
import { expect, expectAccessible, fetchJson, openRoute, test } from "./fixtures";

const instant = (iso: string) => new Date(/(?:Z|[+-]\d{2}:\d{2})$/.test(iso) ? iso : `${iso}+08:00`);

test("any two counties can be compared, and the time shown keeps both under the limit", async ({ page }) => {
  const map = await fetchJson<AirMap>(page, "map.json");
  const counties = countyCells(map);
  const a = counties[0]!, b = counties.find((c) => c.cell !== a.cell)!;
  await page.clock.setFixedTime(instant(map.now!));
  await openRoute(page, "/planner?hours=2&threshold=500");
  await expect(page.getByLabel("地點 A").locator("optgroup").first().locator("option")).toHaveCount(22);
  await page.getByLabel("地點 A").selectOption(a.name);
  await page.getByLabel("地點 B").selectOption(b.name);
  await expect(page).toHaveURL(new RegExp(`a=${encodeURIComponent(a.name)}.*b=${encodeURIComponent(b.name)}`));
  // One value an hour: no upper bound to choose or to show.
  await expect(page.getByLabel("判讀條件")).toHaveCount(0);
  await expect(page.getByTestId("first-shared-window")).not.toContainText("P90");
  await expect(page.getByTestId("planner-windows-table").locator("thead th")).toHaveCount(2);

  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "下載共同時段 CSV" }).click();
  const [header, first] = (await readFile((await (await pending).path())!, "utf8")).replace(/^\uFEFF/, "").split("\r\n").map((line) => line.split(","));
  const cell = (name: string) => first![header!.indexOf(name)]!;
  const start = map.times.findIndex((t) => instant(t).getTime() === Date.parse(cell("start_utc")));
  const values = [0, 1].flatMap((k) => [a.cell.layers.aqi[start + k]!, b.cell.layers.aqi[start + k]!]);
  expect(Number(cell("highest_p50"))).toBe(Math.max(...values));
  expect(cell("highest_p90")).toBe("");
  expect(cell("rule")).toBe("point");
  await expectAccessible(page);
});

test("two counties of one grid cell say that the forecast is the same", async ({ page }) => {
  const map = await fetchJson<AirMap>(page, "map.json");
  const shared = map.cells.find((cell) => cell.counties.length > 1);
  test.skip(!shared, "no cell holds two counties");
  await page.clock.setFixedTime(instant(map.now!));
  await openRoute(page, `/planner?${new URLSearchParams({ a: shared!.counties[0]!, b: shared!.counties[1]! })}`);
  await expect(page.getByTestId("same-cell")).toContainText("預報完全相同");
});

test("a county without the grid file falls back in plain words", async ({ page, watch }) => {
  await page.route("**/data/map.json", (route) => route.abort());
  await openRoute(page, `/planner?${new URLSearchParams({ a: "臺北市" })}`);
  await expect(page.getByText("目前沒有「臺北市」的預報")).toBeVisible();
  await expect(page.getByLabel("地點 A").locator("optgroup")).toHaveCount(1);
  // The blocked file is the only thing allowed to fail here.
  expect(watch.errors.filter((e) => !e.includes("map.json") && !e.includes("ERR_FAILED"))).toEqual([]);
  watch.errors.length = 0;
});

test("the county chosen on the overview is where the planner starts", async ({ page }) => {
  const map = await fetchJson<AirMap>(page, "map.json");
  await page.clock.setFixedTime(instant(map.now!));
  const county = countyCells(map)[0]!.name;
  await openRoute(page, "/");
  await page.getByRole("combobox", { name: "你的縣市" }).selectOption(county);
  await page.getByRole("link", { name: "和另一地找共同時段" }).click();
  await expect(page.getByLabel("地點 A")).toHaveValue(county);
  await openRoute(page, "/planner");
  await expect(page.getByLabel("地點 A")).toHaveValue(county);
  // The other side starts as a county in another cell, so the comparison says something.
  const other = await page.getByLabel("地點 B").inputValue();
  expect(countyCells(map).find((c) => c.name === other)!.cell).not.toBe(countyCells(map)[0]!.cell);
});
