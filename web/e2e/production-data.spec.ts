import { expect, expectAccessible, fetchJson, openRoute, test } from "./fixtures";
// Independent oracle: never reuse the application parser when checking production timestamps.
const forecastInstant = (value: string) => Date.parse(/(?:Z|[+-]\d{2}:\d{2})$/.test(value) ? value : `${value}+08:00`);

interface Provenance {
  provider: string;
  ozone_unit: string;
  data_source: string;
  is_simulated: boolean;
  is_model_estimate: boolean;
  native_temporal_resolution_hours: number;
  api_output_temporal_resolution_hours: number;
  spatial_resolution_km: number;
  rows: number;
  stations: number;
  input_sha256: string;
}

interface Overview {
  stations: { station: string; forecast: { t: string }[] }[];
}

test.describe("正式公開空品模型資料", () => {
  test("the public site labels Open-Meteo/CAMS estimates and renders usable locations", async ({ page }) => {
    const provenance = await fetchJson<Provenance>(page, "provenance.json");
    const overview = await fetchJson<Overview>(page, "overview.json");
    const whatif = await fetchJson<{ inputs: { key: string; unit: string }[] }>(page, "whatif.json");
    expect(whatif.inputs.find((input) => input.key === "o3_now")!.unit).toBe(provenance.ozone_unit);

    expect(provenance.provider).toBe("open_meteo_cams_global");
    expect(provenance.data_source).toBe("Open-Meteo CAMS Global model estimates");
    expect(provenance.is_model_estimate).toBe(true);
    expect(provenance.is_simulated).toBe(false);
    expect(provenance.native_temporal_resolution_hours).toBe(3);
    expect(provenance.api_output_temporal_resolution_hours).toBe(1);
    expect(provenance.spatial_resolution_km).toBe(45);
    expect(provenance.rows).toBeGreaterThan(0);
    expect(provenance.stations).toBe(overview.stations.length);
    expect(provenance.input_sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(overview.stations.length).toBeGreaterThan(0);

    // The forecast must start near the build. An archive ending at yesterday 23:00 still passes the
    // pinned-clock checks below while the live site shows only a few future hours (2026-11-03).
    const buildTime = Date.now();
    for (const station of overview.stations) {
      const remaining = station.forecast.filter((hour) => forecastInstant(hour.t) >= buildTime).length;
      expect(remaining, `${station.station}: future forecast hours at build time`).toBeGreaterThanOrEqual(18);
    }

    const firstForecast = overview.stations[0]!.forecast[0]!;
    const evaluationTime = forecastInstant(firstForecast.t) + 30 * 60_000;
    expect(Number.isFinite(evaluationTime)).toBe(true);
    await page.clock.install({ time: evaluationTime });
    await page.clock.setFixedTime(evaluationTime);

    await openRoute(page, "/");
    await expect(page.getByTestId("data-badge")).toHaveText("CAMS 模型估算");
    await expect(page.getByTestId("outlook-remaining")).toContainText("預報可用");
    await expect(page.getByTestId("outlook-remaining")).toBeInViewport();
    await expect(page.locator(".taiwan-map a")).toHaveCount(overview.stations.length);
    await page.locator(".station-card").first().click();
    const stationName = await page.locator(".station-head h1").textContent();
    const selectedStation = overview.stations.find((station) => station.station === stationName);
    expect(selectedStation).toBeDefined();
    const forecastTable = page.getByTestId("forecast-table");
    const asOfMs = Number(await forecastTable.getAttribute("data-as-of-ms"));
    expect(Number.isFinite(asOfMs)).toBe(true);
    const displayedTimes = await forecastTable.locator("tbody tr[data-forecast-time]").evaluateAll((rows) =>
      rows.map((row) => row.getAttribute("data-forecast-time") ?? ""),
    );
    const expectedFutureTimes = selectedStation!.forecast
      .filter((hour) => {
        const timestamp = forecastInstant(hour.t);
        return Number.isFinite(timestamp) && timestamp >= asOfMs;
      })
      .map((hour) => hour.t);
    expect(asOfMs).toBe(evaluationTime);
    expect(expectedFutureTimes.length).toBeGreaterThanOrEqual(2);
    expect(displayedTimes).toEqual(expectedFutureTimes);
    expect(displayedTimes.length).toBeLessThanOrEqual(24);
    const bestWindow = page.getByTestId("best-window");
    await expect(bestWindow).toHaveCount(1);
    const bestStart = await bestWindow.getAttribute("data-window-start");
    expect(bestStart).toBeTruthy();
    expect(forecastInstant(bestStart!)).toBeGreaterThanOrEqual(asOfMs);

    const lastForecastMs = Math.max(...selectedStation!.forecast.map((hour) => forecastInstant(hour.t)));
    await page.clock.setFixedTime(lastForecastMs + 1);
    await page.reload();
    await expect(page.getByTestId("planner-result")).toContainText("不足");
    await expect(forecastTable.locator("tbody tr[data-forecast-time]")).toHaveCount(0);
    await expect(bestWindow).toHaveCount(0);
    await expectAccessible(page);

    await page.clock.setFixedTime(evaluationTime);
    await openRoute(page, "/planner?hours=1&threshold=500");
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "下載共同時段 CSV" }).click();
    expect((await download).suggestedFilename()).toBe("aqi-shared-windows.csv");

    await openRoute(page, "/data");
    await expect(page.getByTestId("data-source")).toHaveText("Open-Meteo · CAMS Global");
    await expect(page.getByTestId("integrity-summary")).toHaveText("7/7");
    await expect(page.getByText(/不是測站實測/)).toBeVisible();
    await expectAccessible(page);
  });
});

test("正式公開地圖資料符合契約，無格點時呈現可用的替代入口", async ({ page }) => {
  const map = await fetchJson<import("../src/lib/types").AirMap>(page, "map.json");
  const provenance = await fetchJson<Provenance>(page, "provenance.json");
  expect(map.units).toMatchObject({ aqi: "", pm25: "μg/m³", pm10: "μg/m³", o3: provenance.ozone_unit });
  if (map.status === "unavailable") {
    expect(map).toMatchObject({ now: null, times: [], cells: [] });
    await openRoute(page, "/map");
    await expect(page.getByRole("link", { name: "空品總覽", exact: true })).toBeVisible();
    return;
  }
  expect(map.status).toBe("ok");
  expect(map.cell_degrees).toBe(0.4);
  expect(map.now).not.toBeNull();
  expect(map.times).toContain(map.now!);
  expect(map.times.length).toBeGreaterThan(24);
  expect(map.cells.length).toBeGreaterThan(0);
  const times = map.times.map(forecastInstant);
  expect(times.every(Number.isFinite)).toBe(true);
  for (let i = 1; i < times.length; i++) expect(times[i]! - times[i - 1]!).toBe(3_600_000);
  expect(new Set(map.cells.map(cell => `${cell.latitude},${cell.longitude}`)).size).toBe(map.cells.length);
  for (const cell of map.cells) {
    expect(cell.latitude).toBeGreaterThan(20);
    expect(cell.latitude).toBeLessThan(27);
    expect(cell.longitude).toBeGreaterThan(117);
    expect(cell.longitude).toBeLessThan(124);
    expect(typeof cell.near).toBe("string");
    expect(Array.isArray(cell.counties)).toBe(true);
    for (const key of ["aqi", "pm25", "pm10", "o3"] as const) {
      expect(cell.layers[key]).toHaveLength(times.length);
      expect(cell.layers[key].every(value => value === null || Number.isFinite(value) && value >= 0)).toBe(true);
    }
  }
});
