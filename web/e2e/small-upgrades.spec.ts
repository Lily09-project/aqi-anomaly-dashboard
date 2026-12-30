import { readFile } from "node:fs/promises";
import type { AirMap, Overview } from "../src/lib/types";
import { expect, fetchJson, openRoute, reloadWhenIdle, test } from "./fixtures";

const asTime = (value: string) => new Date(/(?:Z|[+-]\d{2}:\d{2})$/.test(value) ? value : value + "+08:00");

test("home shows saved county and keeps its shortcut after reload", async ({ page }) => {
  const map = await fetchJson<AirMap>(page, "map.json");
  const name = map.cells.flatMap((cell) => cell.counties)[0]!;
  await page.clock.setFixedTime(asTime(map.now!));
  await openRoute(page, "/");
  await page.getByRole("combobox", { name: "你的縣市", exact: true }).selectOption(name);
  const personal = page.getByRole("region", { name: "我的空品首頁" });
  await expect(personal.getByRole("link", { name, exact: true })).toBeVisible();
  await reloadWhenIdle(page);
  await expect(personal).toContainText("目前 AQI");
  await expect(personal.getByRole("link", { name: "查看通勤預報" })).toHaveAttribute("href", "#/commute");
});

test("activity presets set duration and stale forecasts remove the recommendation", async ({ page }) => {
  const map = await fetchJson<AirMap>(page, "map.json");
  await page.clock.setFixedTime(asTime(map.now!));
  await openRoute(page, "/days");
  const planner = page.getByRole("region", { name: "戶外活動規劃" });
  await planner.getByRole("combobox", { name: "活動", exact: true }).selectOption("ride");
  await expect(planner.getByLabel("活動時長")).toHaveValue("3");
  await planner.getByLabel("AQI 門檻").selectOption("general");
  await expect(planner.getByTestId("activity-window")).toContainText(/AQI|沒有/);
  const periods = planner.getByRole("group", { name: "偏好時段" });
  for (const [name, range] of [["上午", /0[6-9]:00–(?:09|10|11|12):00/], ["下午", /1[2-5]:00–1[5-8]:00/], ["晚間", /1[89]:00–2[12]:00/]] as const) {
    const button = periods.getByRole("button", { name });
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(planner.getByTestId("activity-window")).toContainText(range);
  }
  await periods.getByRole("button", { name: "全部" }).click();
  await expect(planner).toContainText("6–22 點");
  await page.clock.setFixedTime(new Date("2035-01-01T00:00:00Z"));
  await reloadWhenIdle(page);
  await expect(page.getByText("預報已經過期", { exact: true })).toBeVisible();
  await expect(planner).toHaveCount(0);
});

test("three-place CSV and calendar include the third place and hour limits", async ({ page }) => {
  const data = await fetchJson<Overview>(page, "overview.json");
  const [a, b, c] = data.stations.map((item) => item.station);
  await page.clock.setFixedTime(asTime(data.latest));
  await openRoute(page, "/planner?" + new URLSearchParams({ a: a!, b: b!, c: c!, threshold: "500", hours: "2" }));
  const button = page.getByRole("button", { name: /下載三地共同時段 CSV/ });
  const csvPending = page.waitForEvent("download");
  await button.click();
  const csv = await csvPending;
  const lines = (await readFile((await csv.path())!, "utf8")).trim().split(/\r?\n/);
  expect(csv.suggestedFilename()).toBe("aqi-three-place-windows.csv");
  expect(lines[0]).toContain("location_c");
  expect(lines[1]).toContain(c!);
  const [start, end] = lines[1]!.split(",");
  expect(Date.parse(end!) - Date.parse(start!)).toBe(2 * 3_600_000);
  const icsPending = page.waitForEvent("download");
  await page.getByTestId("three-place-windows").getByRole("button", { name: /加入行事曆/ }).first().click();
  const ics = await icsPending;
  expect(ics.suggestedFilename()).toBe("aqi-three-place-window.ics");
  const calendar = (await readFile((await ics.path())!, "utf8")).replace(/\r\n /g, "");
  expect(calendar).toContain(c!);
  const basic = (stamp: string) => stamp.replace(/[-:]/g, "").replace(".000Z", "Z");
  expect(calendar).toContain("DTSTART:" + basic(start!));
  expect(calendar).toContain("DTEND:" + basic(end!));
});
