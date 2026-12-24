import { expect, openRoute, test } from "./fixtures";

test("shortlist persists two distinct selections across reload", async ({ page }) => {
  const data = await (await page.request.get("./data/overview.json")).json();
  const places = data.stations.slice(0, 2).map((row: { station: string }) => encodeURIComponent(row.station));
  await openRoute(page, "/station/" + places[0]);
  await page.getByTestId("favorite-toggle").click();
  await openRoute(page, "/station/" + places[1]);
  await page.reload();
  const shelf = page.getByTestId("paired-favorites");
  await shelf.locator("summary").click();
  await expect(shelf.locator("a")).toHaveCount(1);
  await shelf.locator("a").click();
  await expect(page).toHaveURL(/planner.*a=.*b=/);
  const params = new URLSearchParams(new URL(page.url()).hash.split("?")[1]);
  expect(params.get("a")).toBe(data.stations[1].station);
  expect(params.get("b")).toBe(data.stations[0].station);
});

test("map filtering supports empty results and reset", async ({ page }) => {
  await openRoute(page, "/");
  const field = page.getByLabel("篩選地圖與表格");
  await field.fill("不存在的地點xyz");
  await expect(page.getByText(/沒有符合的地點，請換個關鍵字/)).toBeVisible();
  await page.getByRole("button", { name: "清除地圖篩選" }).click();
  await expect(field).toHaveValue("");
  await expect(page.locator(".home-map svg").first()).toBeVisible();
});
