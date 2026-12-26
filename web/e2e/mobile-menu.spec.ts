import { expect, expectAccessible, openNavigation, openRoute, test } from "./fixtures";

test("the phone menu opens the other pages and closes like a menu", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openRoute(page, "/");
  const nav = page.getByRole("navigation", { name: "主要頁面" });
  const toggle = nav.locator(".nav-more summary");
  const model = nav.getByRole("link", { name: "模型監控" });
  await expect(nav.getByRole("link")).toHaveCount(4);
  await expect(model).toBeHidden();

  // Esc closes it and gives focus back to the toggle.
  await openNavigation(page);
  await expect(nav.getByRole("link")).toHaveCount(10);
  await expectAccessible(page);
  await model.focus();
  await page.keyboard.press("Escape");
  await expect(model).toBeHidden();
  await expect(toggle).toBeFocused();

  // So does a tap anywhere else.
  await toggle.click();
  await expect(model).toBeVisible();
  await page.locator("main h1").click();
  await expect(model).toBeHidden();

  // Choosing a page closes it, marks "更多" as current and moves focus to the page.
  await toggle.click();
  await model.click();
  await expect(page).toHaveURL(/#\/model$/);
  await expect(model).toBeHidden();
  await expect(toggle).toHaveAttribute("data-current", "true");
  await expect(page.locator("main")).toBeFocused();

  // Choosing the page that is already open only closes the menu.
  await toggle.click();
  await model.click();
  await expect(model).toBeHidden();
  await expect(toggle).toBeFocused();
});

test("wider screens list every page without the menu", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 900 });
  await openRoute(page, "/");
  const nav = page.getByRole("navigation", { name: "主要頁面" });
  await expect(nav.getByRole("link")).toHaveCount(10);
  await expect(nav.locator(".nav-more")).toBeHidden();
});
