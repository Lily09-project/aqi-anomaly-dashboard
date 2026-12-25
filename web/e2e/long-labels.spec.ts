import { expect, fetchJson, openRoute, test } from "./fixtures";
import type { Overview } from "../src/lib/types";

test("the longest AQI level fits wherever a level is shown", async ({ page }) => {
  await openRoute(page, "/");
  const overview = await fetchJson<Overview>(page, "overview.json");
  const longest = overview.categories.map((c) => c.label).sort((a, b) => b.length - a.length)[0]!;
  // Shortly after the snapshot, so the forecast rows are filled whatever day the test runs on.
  await page.clock.setFixedTime(new Date(`${overview.stations[0]!.forecast[0]!.t}:00+08:00`).getTime() - 1_800_000);
  for (const route of ["/", `/station/${encodeURIComponent(overview.stations[0]!.station)}`, "/map"]) {
    await openRoute(page, route);
    await page.reload();
    await expect(page.locator(".aqi-chip").first()).toBeVisible();
    const spilling = await page.evaluate((label) => {
      const labels = Array.from(document.querySelectorAll<HTMLElement>(".aqi-chip small"));
      for (const node of labels) node.textContent = label;
      // Which chips reach past the box they sit in, or over a neighbour?
      const chips = Array.from(document.querySelectorAll<HTMLElement>(".aqi-chip")).filter((c) => c.offsetParent);
      const wide = chips.filter((c) => c.getBoundingClientRect().right > c.parentElement!.getBoundingClientRect().right + 1);
      return { wide: wide.map((c) => c.parentElement!.className || c.parentElement!.tagName), page: document.documentElement.scrollWidth - innerWidth };
    }, longest);
    expect(spilling, route).toEqual({ wide: [], page: 0 });
  }
  await openRoute(page, `/station/${encodeURIComponent(overview.stations[0]!.station)}`);
  const cells = page.locator(".station-hourly li");
  await expect(cells.first()).toBeVisible();
  expect(await cells.evaluateAll((items) => items.filter((li) => li.scrollWidth > li.clientWidth + 1).length)).toBe(0);
});
