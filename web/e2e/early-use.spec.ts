import { expect, test } from "./fixtures";
import type { Page } from "@playwright/test";

/** Hold back the app's script; the returned function lets it through. */
async function holdScript(page: Page) {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/assets\/index-[^/]+\.js$/, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("./", { waitUntil: "commit" });
  await expect(page.locator("[data-prerendered] h1")).toBeVisible();
  return () => release();
}

test("the menu works before the script, and the page asked for opens", async ({ page }) => {
  const release = await holdScript(page);
  await page.getByRole("navigation", { name: "主要頁面" }).getByRole("link", { name: "哪天適合出門" }).click();
  await expect(page).toHaveURL(/#\/days/);
  release();
  await expect(page.locator(".boot")).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "縣市" })).toBeVisible();
});

test("a button tapped before the script answers as soon as it is here", async ({ page }) => {
  const release = await holdScript(page);
  await page.getByRole("button", { name: "切換成深色" }).click();
  release();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("button", { name: "切換成淺色" })).toBeVisible();
});

test("the phone menu opens before the script and stays open when the app takes over", async ({ page, isMobile }) => {
  test.skip(!isMobile, "computers show every page in the menu bar");
  const release = await holdScript(page);
  await page.locator(".site-nav summary").click();
  await expect(page.locator(".site-nav details").getByRole("link", { name: "模型監控" })).toBeVisible();
  release();
  await expect(page.locator(".boot")).toHaveCount(0);
  await page.locator(".site-nav details").getByRole("link", { name: "模型監控" }).click();
  await expect(page).toHaveURL(/#\/model/);
});
