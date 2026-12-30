import type { AirMap, Overview } from "../src/lib/types";
import { expect, fetchJson, openRoute, test } from "./fixtures";

test("county shortcut, activity alternatives and commute difference", async ({page}) => {
  const map = await fetchJson<AirMap>(page,"map.json");
  await page.clock.setFixedTime(new Date(map.now! + "+08:00"));
  const names = map.cells.flatMap(c=>c.counties);
  await openRoute(page,"/");
  await page.getByRole("combobox",{name:"你的縣市",exact:true}).selectOption(names[0]!);
  await expect(page.getByRole("region",{name:"我的空品首頁"})).toContainText("明天");
  await openRoute(page,"/map");
  await page.getByRole("button",{name:"常用 · "+names[0]}).click();
  await openRoute(page,"/days");
  await page.getByRole("region",{name:"戶外活動規劃"}).getByLabel("AQI 門檻").selectOption("general");
  await expect(page.getByRole("list",{name:/前三個/})).toBeVisible();
  await openRoute(page,"/commute");
  await page.getByLabel("住在").selectOption(names[0]!);
  await page.getByLabel("要去").selectOption(names[3]!);
  await expect(page.getByText(/回程與去程最高/).first()).toBeVisible();
});

test("station range and three-place minimum expire", async ({page}) => {
  const data = await fetchJson<Overview>(page,"overview.json");
  await page.clock.setFixedTime(new Date(data.latest + "+08:00"));
  const names = data.stations.map(s=>s.station);
  await openRoute(page,"/station/"+names[0]);
  await expect(page.getByTestId("hourly-range")).toContainText("最高");
  await openRoute(page,"/planner?"+new URLSearchParams({a:names[0]!,b:names[1]!,c:names[2]!,threshold:"500"}));
  await expect(page.getByTestId("lowest-place")).toContainText("峰值最低地點");
  await page.clock.setFixedTime(new Date("2035-01-01T00:00:00Z"));
  await page.reload();
  await expect(page.getByText(/預報已過期/).first()).toBeVisible();
  await expect(page.getByTestId("lowest-place")).toHaveCount(0);
});

test("calendar scrolling controls stay exposed to assistive technology", async ({page})=>{
  await page.setViewportSize({width:320,height:720});
  await openRoute(page,"/anomalies");
  const calendar = page.getByRole("group",{name:/^事件日曆：/});
  await expect(calendar.getByRole("region",{name:"事件日曆",exact:true})).toBeVisible();
  await expect(calendar.getByRole("button",{name:"向右捲動"})).toBeEnabled();
});
