import { DAY_END, DAY_START } from "../src/lib/outing";
import type { AirMap, MapCell } from "../src/lib/types";
import { expect, expectAccessible, fetchJson, openNavigation, openRoute, reloadWhenIdle, test } from "./fixtures";

const HOUR = 3_600_000;
const clock = (iso: string) => new Date(`${iso}:00+08:00`).getTime();

/** Daytime peak of every day still ahead, counted straight from the file. */
function peaks(map: AirMap, cell: MapCell, nowMs: number) {
  const days: Record<string, number[]> = {};
  map.times.forEach((t, i) => {
    const hour = Number(t.slice(11, 13)), value = cell.layers.aqi[i];
    if (clock(t) >= nowMs && hour >= DAY_START && hour < DAY_END && value != null) (days[t.slice(0, 10)] ??= []).push(value);
  });
  return Object.entries(days).filter(([, values]) => values.length >= 3).map(([date, values]) => ({ date, peak: Math.max(...values) }));
}

test("each day shows its own daytime peak and the best day is the lowest one", async ({ page }) => {
  const map = await fetchJson<AirMap>(page, "map.json");
  const now = clock(map.now!) + HOUR / 2;
  await page.clock.setFixedTime(now);
  // Days that differ clearly say more than days that are alike, so take the county with the widest spread.
  const spread = (cell: MapCell) => { const p = peaks(map, cell, now).map((d) => d.peak); return Math.max(...p) - Math.min(...p); };
  const cell = map.cells.filter((c) => c.counties.length).sort((a, b) => spread(b) - spread(a))[0]!;
  const county = cell.counties[0]!;
  await openRoute(page, `/days?${new URLSearchParams({ county })}`);
  const expected = peaks(map, cell, now);
  expect(expected.length).toBeGreaterThan(1);
  const cards = page.getByTestId("day-card");
  await expect(cards).toHaveCount(expected.length);
  for (const [i, { peak }] of expected.entries()) await expect(cards.nth(i).locator(".day-peak-value")).toHaveText(String(Math.round(peak)));
  // The chart comes with a table of the same hours.
  const hours = map.times.filter((t) => clock(t) >= now && Number(t.slice(11, 13)) >= DAY_START && Number(t.slice(11, 13)) < DAY_END && expected.some((d) => t.startsWith(d.date)));
  await expect(page.locator("figure.chart-frame details table tbody tr")).toHaveCount(hours.length);
  const answer = page.getByTestId("days-answer");
  await expect(answer).toContainText(county);
  const lowest = Math.min(...expected.map((d) => d.peak));
  if (spread(cell) >= 5) {
    await expect(page.locator(".day-card[data-best]")).toHaveCount(1);
    await expect(page.locator(".day-card[data-best] .day-peak-value")).toHaveText(String(Math.round(lowest)));
    await expect(answer).toContainText(String(Math.round(lowest)));
  } else await expect(answer).toContainText("差不多");
  await expectAccessible(page);
});

test("the ranking covers all 22 counties, follows the chosen day and leads to a county", async ({ page }) => {
  const map = await fetchJson<AirMap>(page, "map.json");
  const now = clock(map.now!) + HOUR / 2;
  await page.clock.setFixedTime(now);
  await openRoute(page, "/days");
  const rank = page.getByTestId("county-rank");
  await expect(rank.getByRole("button")).toHaveCount(22);
  const shown = async () => (await rank.locator(".aqi-chip").allInnerTexts()).map((text) => Number(text.match(/\d+/)![0]));
  const seats = map.cells.filter((c) => c.counties.length);
  const frame = map.times.indexOf(map.now!);
  const sorted = (values: number[]) => values.map(Math.round).sort((a, b) => a - b);
  expect(await shown()).toEqual(sorted(seats.map((c) => c.layers.aqi[frame]!)));

  await page.getByRole("group", { name: "比較的時間" }).getByText("明天", { exact: true }).click();
  const tomorrow = new Date(now + 8 * HOUR + 24 * HOUR).toISOString().slice(0, 10);
  await expect(page).toHaveURL(new RegExp(`day=${tomorrow}`));
  await expect(page.getByTestId("rank-answer")).toContainText("明天白天空氣最好的是");
  expect(await shown()).toEqual(sorted(seats.map((c) => peaks(map, c, now).find((d) => d.date === tomorrow)!.peak)));

  // The address carries both choices, and a county in the list opens its own days.
  const last = rank.getByRole("button").last();
  const county = (await last.innerText()).trim();
  await last.click();
  await expect(page.getByRole("combobox", { name: "縣市" })).toHaveValue(county);
  await expect(page.getByTestId("days-answer")).toContainText(county);
  await page.reload();
  await expect(page.getByTestId("days-answer")).toContainText(county);
  await expect(page.getByTestId("rank-answer")).toContainText("明天");
});

test("a county saved on the overview is used, and an old snapshot gives no advice", async ({ page }) => {
  const map = await fetchJson<AirMap>(page, "map.json");
  const county = map.cells.find((c) => c.counties.length)!.counties[0]!;
  await page.addInitScript((name) => localStorage.setItem("taiwan-air-lab:my-county", name), county);
  await page.clock.setFixedTime(clock(map.now!) + HOUR / 2);
  await openRoute(page, "/");
  await page.locator(".my-county").getByRole("link", { name: "看三天裡哪天最好" }).click();
  await expect(page.getByTestId("days-answer")).toContainText(county);
  await openRoute(page, "/");
  await (await openNavigation(page)).getByRole("link", { name: "哪天適合出門" }).click();
  await expect(page.getByTestId("days-answer")).toContainText(county);

  await page.clock.setFixedTime(clock(map.now!) + 25 * HOUR);
  await reloadWhenIdle(page);
  await expect(page.getByTestId("page-answer")).toContainText("預報已經過期");
  await expect(page.getByTestId("day-card")).toHaveCount(0);
  await expect(page.getByTestId("rank-answer")).toContainText("這份快照裡");
});

test("without the grid file the page explains itself", async ({ page }) => {
  const { createHash } = await import("node:crypto");
  const map = await fetchJson<AirMap>(page, "map.json");
  const manifest = await fetchJson<{ files: Record<string, string> }>(page, "manifest.json");
  const body = JSON.stringify({ ...map, status: "unavailable", now: null, times: [], cells: [] });
  manifest.files["map.json"] = createHash("sha256").update(body).digest("hex");
  await page.route("**/data/map.json", (route) => route.fulfill({ body, contentType: "application/json" }));
  await page.route("**/data/manifest.json", (route) => route.fulfill({ json: manifest }));
  await openRoute(page, "/days");
  await expect(page.getByText("這次更新沒有取得縣市預報")).toBeVisible();
});
