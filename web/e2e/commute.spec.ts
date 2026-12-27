import type { AirMap } from "../src/lib/types";
import { expect, expectAccessible, fetchJson, openNavigation, openRoute, reloadWhenIdle, test } from "./fixtures";

const HOUR = 3_600_000;
const clock = (iso: string) => new Date(`${iso}:00+08:00`).getTime();
const day = (ms: number) => new Date(ms + 8 * HOUR).toISOString().slice(0, 10);

test("both trips of each day show the higher end at the hour of leaving, and the choice stays in the browser", async ({ page }) => {
  const map = await fetchJson<AirMap>(page, "map.json");
  const now = clock(map.now!) + HOUR / 2;
  await page.clock.setFixedTime(now);
  await openRoute(page, "/commute");
  await expect(page.getByTestId("commute-answer")).toContainText("選好住哪、去哪");
  await expect(page.getByTestId("commute-day")).toHaveCount(0);
  await expectAccessible(page);

  const seats = map.cells.filter((c) => c.counties.length);
  const [home, work] = [seats[0]!, seats[3]!];
  await page.getByLabel("住在").selectOption(home.counties[0]!);
  await page.getByLabel("要去").selectOption(work.counties[0]!);
  await page.getByLabel("幾點出門").selectOption("7");
  await page.getByLabel("幾點回家").selectOption("19");

  // Counted straight from the file: tomorrow has both trips whatever the hour of the snapshot.
  const tomorrow = day(now + 24 * HOUR);
  const card = page.getByTestId("commute-day").filter({ has: page.getByRole("heading", { name: /^明天/ }) });
  for (const [way, hour, from, to] of [["out", "07", home, work], ["back", "19", work, home]] as const) {
    const i = map.times.indexOf(`${tomorrow}T${hour}:00`);
    const [a, b] = [from.layers.aqi[i]!, to.layers.aqi[i]!];
    const leg = card.getByTestId(`leg-${way}`);
    await expect(leg.locator(".leg-figure strong")).toHaveText(String(Math.round(Math.max(a, b))));
    await expect(leg.locator(".leg-ends")).toContainText(`${from.counties[0]} ${Math.round(a)}`);
    await expect(leg.locator(".leg-ends")).toContainText(`${to.counties[0]} ${Math.round(b)}`);
  }
  await expect(page.getByTestId("commute-answer")).toContainText(/(出門|回家)，AQI 約 \d+/);
  await expectAccessible(page);

  // Where someone lives and works is not put in the address.
  expect(page.url()).toMatch(/#\/commute$/);
  await reloadWhenIdle(page);
  await expect(page.getByLabel("要去")).toHaveValue(work.counties[0]!);
  await openRoute(page, "/");
  const line = page.getByTestId("commute-line");
  await expect(line).toContainText(/AQI 約 \d+/);
  await line.getByRole("link", { name: "看每一趟" }).click();
  await page.getByRole("button", { name: "清除設定" }).click();
  await expect(page.getByTestId("commute-day")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("taiwan-air-lab:commute"))).toBeNull();
});

test("the menu and the overview lead to the commute page, and an old snapshot gives no forecast", async ({ page }) => {
  await openRoute(page, "/");
  await page.getByRole("link", { name: "設定住哪、去哪" }).click();
  await expect(page).toHaveURL(/#\/commute$/);
  await openRoute(page, "/map");
  await openNavigation(page);
  await page.getByRole("link", { name: "我的通勤" }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("上下班這兩趟");

  const map = await fetchJson<AirMap>(page, "map.json");
  const [a, b] = map.cells.filter((c) => c.counties.length);
  await page.evaluate(([home, work]) => localStorage.setItem("taiwan-air-lab:commute", JSON.stringify({ home, work, out: 8, back: 18 })), [a!.counties[0]!, b!.counties[0]!]);
  await page.clock.setFixedTime(clock(map.now!) + 30 * HOUR);
  await reloadWhenIdle(page);
  await expect(page.getByTestId("commute-answer")).toHaveText("預報已經過期");
  await expect(page.getByTestId("commute-day")).toHaveCount(0);
});

test("every place that says how today compares with yesterday counts it from the same hours", async ({ page }) => {
  const map = await fetchJson<AirMap>(page, "map.json");
  const i = map.times.indexOf(map.now!), before = map.times.findIndex((t) => clock(t) === clock(map.now!) - 24 * HOUR);
  expect(before).toBeGreaterThanOrEqual(0);
  await page.clock.setFixedTime(clock(map.now!) + HOUR / 2);
  const seats = map.cells.filter((c) => c.counties.length);
  const diff = (c: (typeof seats)[number]) => Math.round(c.layers.aqi[i]!) - Math.round(c.layers.aqi[before]!);
  const count = (test: (d: number) => boolean) => seats.filter((c) => test(diff(c))).reduce((sum, c) => sum + c.counties.length, 0);
  const expected = [[count((d) => d <= -5), "變好"], [count((d) => d >= 5), "變差"], [count((d) => Math.abs(d) < 5), "差不多"]] as const;

  await openRoute(page, "/map");
  const answer = page.getByTestId("map-yesterday");
  for (const [n, word] of expected) if (n) await expect(answer).toContainText(new RegExp(`${n} 個(縣市)?${word}`));
  await openRoute(page, "/days");
  const against = page.getByTestId("rank-yesterday");
  for (const [n, word] of expected) if (n) await expect(against).toContainText(new RegExp(`${n} 個(縣市)?${word}`));
  await expect(page.locator(".days-rank-yesterday")).toHaveCount(seats.length);
  // Another day has no yesterday to compare with.
  await page.getByRole("group", { name: "比較的時間" }).getByText("明天", { exact: true }).click();
  await expect(against).toHaveCount(0);

  const widest = [...seats].sort((a, b) => Math.abs(diff(b)) - Math.abs(diff(a)))[0]!, d = diff(widest);
  await page.evaluate((name) => localStorage.setItem("taiwan-air-lab:my-county", name), widest.counties[0]!);
  await openRoute(page, "/");
  await reloadWhenIdle(page);
  await expect(page.getByTestId("county-yesterday")).toContainText(Math.abs(d) < 5 ? "差不多" : `${d < 0 ? "好，少" : "差，多"} ${Math.abs(d)}`);
});

test("restores two named commute plans with separate hours and keeps them out of the URL", async ({ page }) => {
  const map = await fetchJson<AirMap>(page, "map.json");
  await page.clock.setFixedTime(clock(map.now!));
  const locations = map.cells.filter(cell => cell.counties.length).slice(0, 3).map(cell => cell.counties[0]!);
  await openRoute(page, "/commute");
  const home = page.getByLabel("住在"), work = page.getByLabel("要去"), out = page.getByLabel("幾點出門");
  await home.selectOption(locations[0]!);
  await work.selectOption(locations[1]!);
  await out.selectOption("7");
  const open = () => page.getByText(/^保存的通勤行程/).click();
  await open();
  const save = async (label: string) => {
    await page.getByLabel("行程名稱").fill(label);
    await page.getByRole("button", { name: "保存行程" }).click();
  };
  await save("平日");
  await work.selectOption(locations[2]!);
  await out.selectOption("10");
  await save("週末");
  await save("  週末 ");
  await expect(page.getByText("已有同名行程。")).toBeVisible();
  for (const name of ["三", "四", "五", "六"]) await save(name);
  await save("七");
  await expect(page.getByText("最多可保存六組行程。")).toBeVisible();
  await reloadWhenIdle(page);
  await expect(page.getByText("保存的通勤行程 · 6／6")).toBeVisible();
  await expect(page.getByRole("button", { name: "載入 七", includeHidden: true })).toHaveCount(0);
  await open();
  await page.getByRole("button", { name: "載入 平日" }).click();
  await expect(work).toHaveValue(locations[1]!);
  await expect(out).toHaveValue("7");
  await page.getByRole("button", { name: "載入 週末" }).click();
  await expect(work).toHaveValue(locations[2]!);
  await expect(out).toHaveValue("10");
  await expect(page).toHaveURL(/#\/commute$/);
  await page.getByRole("button", { name: "移除 平日" }).click();
  await expect(page.getByRole("button", { name: "載入 平日" })).toHaveCount(0);
  await expect(work).toHaveValue(locations[2]!);
});
