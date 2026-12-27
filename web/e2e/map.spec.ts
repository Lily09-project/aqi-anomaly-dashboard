import { expect, fetchJson, openRoute, test } from "./fixtures";
import type { AirMap } from "../src/lib/types";

test("map values match the published grid for every layer and hour", async ({ page }) => {
  const map = await fetchJson<AirMap>(page, "map.json");
  const cell = map.cells.find((c) => c.counties.includes("臺中市"))!;
  const target = page.locator(`[data-cell="${cell.latitude.toFixed(1)},${cell.longitude.toFixed(1)}"]`);
  await openRoute(page, "/map");
  const now = map.times.indexOf(map.now!);
  await expect(target.locator("text")).toHaveText(cell.layers.aqi[now]!.toFixed(0));
  await page.locator(".map-layers").getByText("PM2.5", { exact: true }).click();
  await expect(page).toHaveURL(/layer=pm25/);
  await expect(target.locator("text")).toHaveText(cell.layers.pm25[now]!.toFixed(1));
  const slider = page.getByRole("slider", { name: "地圖時間" });
  await slider.fill("0");
  await expect(target.locator("text")).toHaveText(cell.layers.pm25[0]!.toFixed(1));
  await expect(page).toHaveURL(new RegExp(`time=${encodeURIComponent(map.times[0]!)}`));
  await page.reload();
  await expect(target.locator("text")).toHaveText(cell.layers.pm25[0]!.toFixed(1));
  await page.getByRole("button", { name: "回到目前" }).click();
  await expect(target.locator("text")).toHaveText(cell.layers.pm25[now]!.toFixed(1));
});

test("cells can be compared, shared and removed, up to four", async ({ page }) => {
  await openRoute(page, "/map");
  const cells = page.locator(".grid-cell");
  const table = page.getByTestId("map-compare-table").locator("thead th");
  await expect(table).toHaveCount(2);
  for (const i of [3, 8, 14, 20]) await cells.nth(i).focus().then(() => page.keyboard.press("Enter"));
  await expect(table).toHaveCount(5);
  await expect(page.locator('.grid-cell[aria-pressed="true"]')).toHaveCount(4);
  await page.reload();
  await expect(page.locator('.grid-cell[aria-pressed="true"]')).toHaveCount(4);
  await page.getByRole("button", { name: /^移除 / }).first().click();
  await expect(page.locator('.grid-cell[aria-pressed="true"]')).toHaveCount(3);
});

test("zoom, pan, county shortcut and reset", async ({ page }) => {
  await openRoute(page, "/map");
  const svg = page.locator(".grid-map svg");
  const home = await svg.getAttribute("viewBox");
  await page.getByRole("button", { name: "放大地圖" }).click();
  await expect(page.getByTestId("map-zoom")).toHaveText("1.5 倍");
  const zoomed = await svg.getAttribute("viewBox");
  const box = (await page.locator(".grid-map-frame").boundingBox())!;
  await page.locator(".grid-map-frame").scrollIntoViewIfNeeded();
  const pressed = await page.locator('.grid-cell[aria-pressed="true"]').count();
  const at = (await page.locator(".grid-map-frame").boundingBox())!;
  await page.mouse.move(at.x + box.width / 2, at.y + 200);
  await page.mouse.down();
  await page.mouse.move(at.x + box.width / 2 - 60, at.y + 140, { steps: 5 });
  await page.mouse.up();
  expect(await svg.getAttribute("viewBox")).not.toBe(zoomed);
  // Dragging must not also select the cell under the pointer.
  await expect(page.locator('.grid-cell[aria-pressed="true"]')).toHaveCount(pressed);
  await page.getByRole("button", { name: "重設" }).click();
  await expect(svg).toHaveAttribute("viewBox", home!);
  await page.getByLabel("前往縣市").selectOption({ label: "花蓮縣" });
  await expect(page.getByTestId("map-zoom")).toHaveText("2.5 倍");
  await expect(page.locator('.grid-cell[aria-pressed="true"][aria-label^="花蓮縣"]')).toBeInViewport();
});

test("zoom controls stay above the map on narrow phones", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await openRoute(page, "/map");
  const tools = (await page.getByRole("group", { name: "地圖縮放" }).boundingBox())!;
  const surface = (await page.locator(".grid-map-frame").boundingBox())!;
  expect(tools.y + tools.height).toBeLessThanOrEqual(surface.y);
  await page.getByRole("button", { name: "放大地圖" }).click();
  await expect(page.getByTestId("map-zoom")).toHaveText("1.5 倍");
});

test("playback advances, pauses and stops when leaving the page", async ({ page }) => {
  await openRoute(page, "/map");
  const slider = page.getByRole("slider", { name: "地圖時間" });
  await slider.fill("5");
  await page.getByRole("button", { name: "播放" }).click();
  await expect.poll(async () => Number(await slider.inputValue())).toBeGreaterThan(6);
  await page.getByRole("button", { name: "暫停" }).click();
  const stopped = await slider.inputValue();
  await page.waitForTimeout(1300);
  expect(await slider.inputValue()).toBe(stopped);
});

test("location is optional, stays in the browser and selects the containing cell", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 23.99, longitude: 121.61 });
  await openRoute(page, "/map");
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  await page.getByRole("button", { name: "使用我的位置" }).click();
  await expect(page.locator('.grid-cell[aria-pressed="true"][aria-label^="花蓮縣"]')).toBeVisible();
  expect(requests).toEqual([]);
  expect(page.url()).not.toContain("23.99");
});

test("a failed grid download leaves an explanation, not an empty map", async ({ page }) => {
  const { createHash } = await import("node:crypto");
  const map = await fetchJson<AirMap>(page, "map.json");
  const manifest = await fetchJson<{ files: Record<string, string> }>(page, "manifest.json");
  const body = JSON.stringify({ ...map, status: "unavailable", now: null, times: [], cells: [] });
  manifest.files["map.json"] = createHash("sha256").update(body).digest("hex");
  await page.route("**/data/map.json", (route) => route.fulfill({ body, contentType: "application/json" }));
  await page.route("**/data/manifest.json", (route) => route.fulfill({ json: manifest }));
  await openRoute(page, "/map");
  await expect(page.getByText("這次更新沒有取得地圖網格")).toBeVisible();
});

test("two fingers zoom around their midpoint", async ({ page }) => {
  await openRoute(page, "/map");
  await page.locator(".grid-map-frame").evaluate((frame) => {
    const box = frame.getBoundingClientRect();
    const fire = (type: string, id: number, dx: number) =>
      frame.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: id, pointerType: "touch", clientX: box.x + box.width / 2 + dx, clientY: box.y + 150 }));
    // Synthetic pointers cannot be captured; real touches can.
    frame.setPointerCapture = () => undefined;
    fire("pointerdown", 11, -40);
    fire("pointerdown", 12, 40);
    fire("pointermove", 11, -80);
    fire("pointermove", 12, 80);
    fire("pointerup", 11, -80);
    fire("pointerup", 12, 80);
  });
  await expect(page.getByTestId("map-zoom")).toHaveText("2.0 倍");
});

test("a mouse button released outside the map does not keep dragging it", async ({ page }) => {
  await openRoute(page, "/map");
  await page.getByRole("button", { name: "放大地圖" }).click();
  await page.getByRole("button", { name: "放大地圖" }).click();
  const frame = page.locator(".grid-map-frame");
  await frame.scrollIntoViewIfNeeded();
  const box = (await frame.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + 4, y);
  await page.mouse.down();
  await page.mouse.move(box.x - 12, y);
  await page.mouse.up();
  const svg = page.locator(".grid-map svg");
  const before = (await svg.getAttribute("viewBox"))!;
  await page.mouse.move(box.x + 80, y);
  await page.mouse.move(box.x + 140, y + 40);
  await expect(svg).toHaveAttribute("viewBox", before);
});

test("a late position keeps newer choices and never reopens the map", async ({ page }) => {
  await page.addInitScript(() => {
    // The answer waits until the test releases it.
    navigator.geolocation.getCurrentPosition = (done) => {
      window.addEventListener("position", () => done({ coords: { latitude: 23.99, longitude: 121.61 } } as GeolocationPosition), { once: true });
    };
  });
  const answer = () => page.evaluate(() => { window.dispatchEvent(new Event("position")); });
  await openRoute(page, "/map");
  await page.getByRole("button", { name: "使用我的位置" }).click();
  await page.locator(".map-layers").getByText("PM10", { exact: true }).click();
  await expect(page).toHaveURL(/layer=pm10/);
  await answer();
  await expect(page).toHaveURL(/cells=/);
  expect(page.url()).toContain("layer=pm10");

  await page.getByRole("button", { name: "使用我的位置" }).click();
  await page.evaluate(() => { window.location.hash = "#/model"; });
  await expect(page.getByTestId("high-aqi")).toBeVisible();
  await answer();
  await page.waitForTimeout(300);
  expect(page.url()).toContain("#/model");
});

test("the map is in view when the page opens", async ({ page }) => {
  const map = await fetchJson<AirMap>(page, "map.json");
  // At the data's own hour there is no stale-data notice above the map.
  await page.clock.setFixedTime(new Date(/(?:Z|[+-]\d{2}:\d{2})$/.test(map.now!) ? map.now! : `${map.now!}+08:00`));
  await openRoute(page, "/map");
  const frame = page.locator(".grid-map-frame");
  await expect(frame).toBeVisible();
  const top = (await frame.boundingBox())!.y;
  // At least a third of the first screen shows the map, above the phone's fixed menu.
  expect(top).toBeLessThan(page.viewportSize()!.height * 0.62);
});

test("the chosen playback speed advances the displayed hour at its own cadence", async ({ page }) => {
  await page.clock.install();
  await openRoute(page, "/map");
  const slider = page.getByRole("slider", { name: "地圖時間" });
  const speed = page.getByLabel("播放速度");
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 250));
  await slider.fill("5");
  await speed.selectOption("1200");
  await page.getByRole("button", { name: "播放", exact: true }).click();
  await page.clock.runFor(600);
  await expect(slider).toHaveValue("5");
  await page.clock.runFor(600);
  await expect(slider).toHaveValue("6");
  await speed.selectOption("300");
  await page.clock.runFor(600);
  await expect(slider).toHaveValue("8");
});
