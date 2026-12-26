import { expect, expectAccessible, fetchJson, openNavigation, openRoute, test } from "./fixtures";
import type { Model } from "../src/lib/types";

// Regressions found by the full code review and the user-journey pass (2026-11).
interface Overview {
  stations: { station: string }[];
}

test.describe("review regressions", () => {
  test("the station page lists the duration from the URL instead of showing 1 hour", async ({ page }) => {
    const overview = await fetchJson<Overview>(page, "overview.json");
    const name = overview.stations[0]!.station;
    // 5 is valid in the URL (1–12) but is not one of the preset choices.
    await openRoute(page, `/station/${encodeURIComponent(name)}?hours=5`);
    await expect(page.getByLabel("活動時長")).toHaveValue("5");
    await expect(page.getByLabel("活動時長").locator("option:checked")).toHaveText("5 小時");
    const compare = page.getByRole("link", { name: "比較另一個地點" });
    if (page.viewportSize()?.width === 390) {
      const switcher = await page.locator("#station-switch").boundingBox();
      const link = await compare.boundingBox();
      expect(link!.x).toBeGreaterThan(switcher!.x);
      expect(switcher!.height).toBeGreaterThanOrEqual(44);
      expect(link!.height).toBeGreaterThanOrEqual(44);
    }
    await compare.click();
    await expect(page.getByLabel("地點 A")).toHaveValue(name);
    await expect(page.getByLabel("連續時數")).toHaveValue("5");
  });

  test("switching the station keeps keyboard focus on the switcher", async ({ page }) => {
    const overview = await fetchJson<Overview>(page, "overview.json");
    test.skip(overview.stations.length < 2, "needs at least two locations");
    // Browsers pause animation frames in background tabs; focus must not depend on them.
    await page.addInitScript(() => { window.requestAnimationFrame = () => 0; });
    const [first, second] = overview.stations.map((s) => s.station) as [string, string];
    await openRoute(page, `/station/${encodeURIComponent(first)}`);
    const switcher = page.locator("#station-switch");
    await switcher.focus();
    // Real keyboard input: programmatic selectOption does not behave like a person using the arrow keys.
    const options = await switcher.locator("option").allInnerTexts();
    const step = options.indexOf(second) > options.indexOf(first) ? "ArrowDown" : "ArrowUp";
    await page.keyboard.press(step);
    await expect(page.locator("h1")).toHaveText(options[options.indexOf(first) + (step === "ArrowDown" ? 1 : -1)]!);
    await expect(page.locator("#station-switch")).toBeFocused();
  });

  test("picking an event moves focus to its detail, in view on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openRoute(page, "/anomalies");
    const items = page.locator("[data-testid=event-list] a.event-item");
    test.skip((await items.count()) < 3, "needs at least three events");
    await items.nth(2).scrollIntoViewIfNeeded();
    await items.nth(2).click();
    await expect(page.locator("#event-detail")).toBeFocused();
    await expect(page.locator("#event-detail")).toBeInViewport();
  });

  test("the what-if headline never shows a negative AQI", async ({ page }) => {
    await openRoute(page, "/whatif");
    for (const key of ["aqi_now", "pm25_now", "pm10_now"]) {
      const slider = page.locator(`#whatif-${key}`);
      await slider.fill((await slider.getAttribute("min")) ?? "0");
    }
    const headline = (await page.getByTestId("whatif-prediction").innerText()).trim();
    expect(headline).toMatch(/^\d/);
    expect(await page.getByTestId("whatif-interval").innerText()).not.toContain("-");
    // Only the short status line is announced while a slider moves, not the whole panel.
    await expect(page.locator(".whatif-result[aria-live]")).toHaveCount(0);
    await expect(page.locator(".whatif-result [role=status]")).toHaveCount(1);
  });

  test("overview cards that name a station's level carry the same AQI band as their chip", async ({ page }) => {
    await openRoute(page, "/");
    const cards = page.locator("a.insight[data-category]");
    expect(await cards.count()).toBeGreaterThan(0);
    for (const card of await cards.all()) {
      const band = await card.getAttribute("data-category");
      await expect(card.locator(".aqi-chip").first()).toHaveAttribute("data-category", band!);
    }
  });

  test("a link naming a place with no events shows every event and says why", async ({ page }) => {
    await openRoute(page, "/anomalies?station=" + encodeURIComponent("不存在的地點"));
    await expect(page.getByTestId("unknown-station")).toContainText("不存在的地點");
    await expect(page.getByLabel("地點")).toHaveValue("");
    const all = await fetchJson<{ events: unknown[] }>(page, "anomalies.json");
    test.skip(all.events.length === 0, "needs at least one event");
    await expect(page.locator("[data-testid=event-list] a.event-item")).toHaveCount(all.events.length);
  });

  test("the skip link points at the current page, so opening it in a new tab stays on that page", async ({ page }) => {
    await openRoute(page, "/model");
    await expect(page.locator("a.skip-link")).toHaveAttribute("href", "#/model");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await expect(page.locator("main")).toBeFocused();
    await expect(page).toHaveURL(/#\/model$/);
  });

  test("each analysis page header repeats its navigation icon, and external links are marked", async ({ page }) => {
    for (const route of ["/propagation", "/anomalies", "/whatif", "/model", "/planner", "/data"]) {
      await openRoute(page, route);
      await expect(page.locator(".page-head .eyebrow svg.icon")).toHaveCount(1);
      await expect(page.locator(".page-head .eyebrow svg.icon")).toHaveAttribute("aria-hidden", "true");
    }
    // /data is the last page opened: its source links open a new tab and carry the external-link mark.
    const external = page.locator('ul.sources a[target="_blank"]').first();
    await expect(external).toBeVisible();
    expect(await external.evaluate((a) => getComputedStyle(a, "::after").maskImage || getComputedStyle(a, "::after").webkitMaskImage)).toContain("data:image/svg+xml");
  });

  test("the footer links to the source code and its licence, opening a new tab", async ({ page }) => {
    await openRoute(page, "/");
    const links = page.locator(".footer-links a[target=_blank]");
    await expect(links).toHaveCount(2);
    await expect(links.nth(0)).toHaveAttribute("href", "https://github.com/Lily09-project/aqi-anomaly-dashboard");
    await expect(links.nth(1)).toHaveAttribute("href", /\/blob\/main\/LICENSE$/);
    for (const link of await links.all()) await expect(link).toHaveAttribute("rel", /noopener/);
  });

  test("the station page header shows the overview icon like the other pages", async ({ page }) => {
    const overview = await fetchJson<Overview>(page, "overview.json");
    await openRoute(page, `/station/${encodeURIComponent(overview.stations[0]!.station)}`);
    await expect(page.locator(".station-head .eyebrow svg.icon")).toHaveCount(1);
  });

  test("the replay button is labelled play/pause without also being a pressed toggle", async ({ page }) => {
    await openRoute(page, "/propagation");
    const play = page.getByRole("button", { name: "播放" });
    await expect(play).not.toHaveAttribute("aria-pressed", /.*/);
    await play.click();
    await expect(page.getByRole("button", { name: /暫停/ })).not.toHaveAttribute("aria-pressed", /.*/);
  });

  test("editing one segment of the activity time keeps the rest of the field", async ({ page }) => {
    await openRoute(page, "/planner");
    const range = page.locator(".planner-range");
    if (!(await range.evaluate((el: HTMLDetailsElement) => el.open))) await range.locator("summary").click();
    const from = page.getByLabel("最早開始");
    await from.fill("2030-01-02T10:00");
    await expect(page).toHaveURL(/from=2030-01-02T10%3A00|from=2030-01-02T10:00/);
    // Clearing one segment leaves the input incomplete: the typed segments must stay and the route keeps the last value.
    await from.focus();
    await page.keyboard.press("Backspace");
    expect(await from.evaluate((input: HTMLInputElement) => input.validity.badInput)).toBe(true);
    await expect(page).toHaveURL(/from=2030-01-02T10/);
    await page.getByRole("button", { name: "清除時間限制" }).click();
    await expect(from).toHaveValue("");
    await expect(page).not.toHaveURL(/from=/);
  });

  test("the favourite button is named by its visible text and stays in step across tabs", async ({ page, context }) => {
    const overview = await fetchJson<Overview>(page, "overview.json");
    const name = overview.stations[0]!.station;
    await openRoute(page, "/");
    const other = await context.newPage();
    await openRoute(other, `/station/${encodeURIComponent(name)}`);
    const toggle = other.getByRole("button", { name: "加入常用地點" });
    await expect(toggle).not.toHaveAttribute("aria-pressed", /.*/);
    await toggle.click();
    await expect(other.getByRole("button", { name: "移出常用地點" })).toBeVisible();
    // The overview in the first tab picks up the change without a reload.
    await expect(page.locator(".home-favorites")).toContainText(name);
    await other.getByRole("button", { name: "移出常用地點" }).click();
    await expect(page.locator(".home-favorites")).toHaveCount(0);
  });

  test("the overview leads with one highlighted place and its chart, a row per place and the hourly board", async ({ page }) => {
    const overview = await fetchJson<Overview>(page, "overview.json");
    await openRoute(page, "/");
    await expect(page.locator(".hero h1")).toHaveCount(1);
    await expect(page.locator(".hero h1")).toHaveText("台灣的空氣，哪裡最需要注意？");
    await expect(page.getByTestId("hero-answer")).toHaveText(/^.+的 AQI，(現在最高|在這份快照中最高|.+(凌晨|早上|中午|下午|晚上)最高)$/);
    await expect(page.locator(".hero .btn-primary")).toHaveAttribute("href", /^#\/station\//);
    await expect(page.locator(".places .station-card")).toHaveCount(overview.stations.length);
    // Every coloured cell also carries its category, so colour is never the only cue in the data table.
    const cells = page.locator(".board .board-cell[data-category]");
    if (await cells.count()) await expect(page.locator(".board .board-cell.is-peak")).toHaveCount(overview.stations.length);
    await page.locator("details.outlook > summary").click();
    await expect(page.getByTestId("outlook-takeaway")).toBeVisible();
    await expect(page.locator(".outlook figure.chart-frame")).toBeVisible();
    await expectAccessible(page);
    const width = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(width).toBeLessThanOrEqual(0);
  });
});

test.describe("analysis pages answer their question", () => {
  test("each analysis page asks a question and answers it from the data", async ({ page }) => {
    const model = await fetchJson<Model>(page, "model.json");
    const beats = model.horizons.filter((h) => h.mae < h.persistence_mae).length;
    await openRoute(page, "/model");
    await expect(page.locator("h1")).toHaveText("預報值得相信嗎？");
    await expect(page.getByTestId("page-answer")).toContainText(`${beats}/${model.horizons.length}`);
    await expect(page.locator(".skill-bar")).toHaveCount(model.horizons.length);
    await expect(page.locator(".skill-bar[data-loses]")).toHaveCount(model.horizons.length - beats);

    const anomalies = await fetchJson<{ events: { start: string }[] }>(page, "anomalies.json");
    await openRoute(page, "/anomalies");
    await expect(page.locator("h1")).toHaveText("什麼時候異常偏高？");
    await expect(page.getByTestId("anomaly-answer")).toContainText(`共 ${anomalies.events.length} 起`);
    const linkedDays = await page.locator(".calendar-day[data-event]").count();
    const eventDays = new Set(anomalies.events.map((e) => e.start.slice(0, 10))).size;
    expect(linkedDays).toBeGreaterThanOrEqual(eventDays);
    expect(linkedDays).toBeLessThanOrEqual(anomalies.events.length);

    const propagation = await fetchJson<{ links: unknown[] }>(page, "propagation.json");
    await openRoute(page, "/propagation");
    await expect(page.locator("h1")).toHaveText("誰的 PM2.5 先變化？");
    await expect(page.locator(".pair-card")).toHaveCount(propagation.links.length);

    await openRoute(page, "/whatif");
    await expect(page.locator("h1")).toHaveText("條件改變，下一小時 AQI 會怎樣？");
    await expect(page.getByTestId("page-answer").getByTestId("whatif-prediction")).toBeVisible();
    await expect(page.getByTestId("whatif-versus")).toContainText("目前");
    await expectAccessible(page);
  });

  test("the phone tab bar shows short labels but keeps the full page names", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await openRoute(page, "/model");
    const nav = page.getByRole("navigation", { name: "主要頁面" });
    await expect(nav.getByRole("link", { name: "空品總覽" })).toBeVisible();
    await expect(nav.locator(".nav-short").filter({ hasText: "總覽" })).toBeVisible();
    const tabs = nav.locator("a:visible, .nav-more summary");
    await expect(tabs).toHaveCount(5);
    const heights = await tabs.evaluateAll((all) => all.map((tab) => Math.round(tab.getBoundingClientRect().height)));
    expect(new Set(heights).size).toBe(1);
    await openNavigation(page);
    await expect(nav.getByRole("link", { name: "資料可信度" })).toBeVisible();
  });
});
