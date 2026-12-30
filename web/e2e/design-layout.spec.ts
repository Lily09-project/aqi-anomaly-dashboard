import { expect, openRoute, test } from "./fixtures";
const ROUTES = [
  "/",
  "/station/前金測站",
  "/propagation",
  "/anomalies",
  "/map",
  "/whatif",
  "/model",
  "/accuracy",
  "/planner",
  "/days",
  "/commute",
  "/data",
];
test("redesigned pages reflow with 200 percent text and retain reachable navigation", async ({ page }, testInfo) => {
  for (const route of ROUTES) {
    await openRoute(page, route);
    await page.locator(".state-loading").first().waitFor({ state: "detached" });
    await page.addStyleTag({ content: "html{font-size:200% !important}" });
    const layout = await page.evaluate(() => {
      const main = document.querySelector("main")!.getBoundingClientRect();
      const nav = document.querySelector(".site-nav")!.getBoundingClientRect();
      const offenders = Array.from(document.querySelectorAll("main *, .site-header *")).filter(el => {
        const rect = el.getBoundingClientRect();
        return rect.right > document.documentElement.clientWidth + 1 && !el.parentElement?.closest(".table-scroll, .site-nav");
      }).slice(0,8).map(el => ({ tag: el.tagName, cls: el.className, text: el.textContent?.slice(0,50) }));
      return { offenders, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        mainLeft: main.left, navRight: nav.right, navPosition: getComputedStyle(document.querySelector(".site-header")!).position };
    });
    expect(layout.overflow, route + JSON.stringify(layout.offenders)).toBeLessThanOrEqual(1);
    if (page.viewportSize()!.width >= 1200)
      expect(layout.mainLeft, "sidebar must not overlap main").toBeGreaterThanOrEqual(layout.navRight);
    await expect(page.locator("main h1")).toBeVisible();
    await testInfo.attach(route === "/" ? "home-200-percent" : route.replaceAll("/", "-") + "-200-percent",
      { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
    await page.locator("style").last().evaluate(node => node.remove());
  }
});

test("the site name and the longest data badge each fit on one line", async ({ page }) => {
  await openRoute(page, "/");
  // The sample build shows a shorter badge than the public site.
  await page.getByTestId("data-badge").evaluate((badge) => { badge.lastChild!.textContent = "CAMS 模型估算"; });
  for (const width of [360, 375, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const lines = await page.evaluate(() => [".site-header .brand-text strong", ".data-badge"].map((selector) => {
      const range = document.createRange();
      range.selectNodeContents(document.querySelector(selector)!.lastChild!);
      return new Set(Array.from(range.getClientRects(), (rect) => Math.round(rect.top))).size;
    }));
    expect(lines, `${width}px`).toEqual([1, 1]);
  }
});

test("station cards span the full list independently of saved county styles", async ({ page }) => {
  await openRoute(page, "/");
  const list = page.locator(".station-list");
  const card = list.locator(".station-card").first();
  await expect(card).toBeVisible();
  const width = await list.evaluate((element) => element.clientWidth);
  expect(await card.evaluate((element) => element.getBoundingClientRect().width)).toBeGreaterThanOrEqual(width - 1);
});
