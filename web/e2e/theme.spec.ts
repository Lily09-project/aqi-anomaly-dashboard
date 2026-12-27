import { expect, expectAccessible, openRoute, reloadWhenIdle, test } from "./fixtures";

const ROUTES = ["/", "/station/前金測站", "/propagation", "/anomalies", "/map", "/map?layer=pm25", "/whatif", "/model", "/accuracy", "/planner", "/days", "/commute", "/data"];
const DARK = "rgb(14, 26, 43)";
const LIGHT = "rgb(246, 249, 252)";
const background = (page: import("@playwright/test").Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

test("the toggle switches the theme, remembers it and restores it before the first paint", async ({ page }) => {
  await openRoute(page, "/");
  const toDark = page.getByRole("button", { name: "切換成深色" });
  const box = (await toDark.boundingBox())!;
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  expect(await background(page)).toBe(LIGHT);

  await toDark.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("button", { name: "切換成淺色" })).toBeFocused();
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#0e1a2b");
  await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute("content", "dark");
  await expect.poll(() => background(page)).toBe(DARK);

  // Reloading while a file is still on its way would count as a failed request.
  await page.waitForLoadState("networkidle");
  // Hold the app back: the waiting screen alone must already be dark.
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(/\/assets\/index-[^/]+\.js/, async (route) => { await held; await route.continue(); });
  await page.reload({ waitUntil: "commit" });
  await expect(page.locator(".boot h1")).toBeVisible();
  expect(await background(page)).toBe(DARK);
  await expectAccessible(page);
  release();
  await expect(page.locator(".boot")).toHaveCount(0);

  await page.getByRole("button", { name: "切換成淺色" }).click();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme");
  await reloadWhenIdle(page);
  await expect(page.getByRole("button", { name: "切換成深色" })).toBeVisible();
  expect(await background(page)).toBe(LIGHT);
});

test("every page stays accessible in the dark theme", async ({ page }) => {
  test.slow(!process.env.CI, "many axe passes on a shared local CPU");
  await page.addInitScript(() => localStorage.setItem("aqi:theme", "dark"));
  for (const route of ROUTES) {
    await openRoute(page, route);
    await page.locator(".state-loading").first().waitFor({ state: "detached" });
    // Closed sections hold tables and charts too.
    await page.evaluate(() => document.querySelectorAll<HTMLDetailsElement>("main details").forEach((details) => { details.open = true; }));
    expect(await background(page), route).toBe(DARK);
    await expectAccessible(page);
  }
});

test("blocked storage keeps the site usable and the toggle working", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", { get() { throw new DOMException("blocked", "SecurityError"); } });
  });
  await openRoute(page, "/");
  await page.getByRole("button", { name: "切換成深色" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("numbers on the map stay readable on every colour in both themes", async ({ page }) => {
  // axe skips SVG text, and the published hours rarely contain every level, so paint one cell with each tone.
  await openRoute(page, "/map");
  for (const theme of ["light", "dark"]) {
    const contrast = await page.evaluate((name) => {
      if (name === "dark") document.documentElement.dataset.theme = name;
      const context = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true })!;
      const luminance = (color: string) => {
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
        const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      };
      const cell = document.querySelector<SVGGElement>(".grid-cell")!;
      const tones = [...["good", "moderate", "sensitive", "unhealthy", "very-unhealthy", "hazardous"].map((v) => ["category", v]), ...["0", "1", "2", "3", "4"].map((v) => ["step", v])];
      return tones.map(([key, value]) => {
        delete cell.dataset.category;
        delete cell.dataset.step;
        cell.dataset[key!] = value;
        const [low, high] = ["rect", "text"].map((tag) => luminance(getComputedStyle(cell.querySelector(tag)!).fill)).sort((a, b) => a - b);
        return { tone: `${key} ${value}`, ratio: (high! + 0.05) / (low! + 0.05) };
      });
    }, theme);
    for (const { tone, ratio } of contrast) expect(ratio, `${theme}: ${tone}`).toBeGreaterThanOrEqual(4.5);
  }
});
