import { expect, openRoute, test } from "./fixtures";

test("shortlist persists two distinct selections across reload", async ({ page }) => {
  const data = await (await page.request.get("./data/overview.json")).json();
  const places = data.stations.slice(0, 2).map((row: { station: string }) => encodeURIComponent(row.station));
  await openRoute(page, "/station/" + places[0]);
  const shelf = page.getByTestId("shortlist");
  await shelf.locator("summary").click();
  await shelf.getByRole("button", { name: /^加入 / }).first().click();
  await openRoute(page, "/station/" + places[1]);
  await page.reload();
  await shelf.locator("summary").click();
  await shelf.getByRole("button", { name: /^加入 / }).first().click();
  await page.reload();
  await shelf.locator("summary").click();
  await expect(shelf.locator("li")).toHaveCount(2);
  await shelf.locator("a").click();
  await expect(page).toHaveURL(/planner.*a=.*b=/);
});
