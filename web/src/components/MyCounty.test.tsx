// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LoaderContext } from "../app/hooks";
import type { Loader } from "../lib/data";
import { addHours, taiwanLocalTimestampMs } from "../lib/format";
import type { AirMap } from "../lib/types";
import { MyCounty } from "./MyCounty";

const START = "2026-12-25T07:00";
const NOW = taiwanLocalTimestampMs(START)! + 30 * 60_000;
const CATEGORIES = [{ upper: 500, key: "good", label: "良好" }];

/** One county whose value at START is followed by `future`, one entry per hour. */
function show(future: (number | null)[], nowMs = NOW) {
  const aqi = [50, ...future];
  const map = {
    status: "ok", now: START, times: aqi.map((_, i) => addHours(START, i)),
    cells: [{ latitude: 25, longitude: 121.5, counties: ["甲市"], near: "甲市", layers: { aqi, pm25: aqi, pm10: aqi, o3: aqi } }],
  } as unknown as AirMap;
  const loader = { load: () => Promise.resolve(map), manifest: () => new Promise(() => undefined), verifiedFiles: () => [], subscribe: () => () => undefined, hasDeploymentChanged: () => false } as unknown as Loader;
  render(<LoaderContext.Provider value={loader}><MyCounty categories={CATEGORIES} thresholds={{ sensitive: 100, general: 150 }} nowMs={nowMs} /></LoaderContext.Provider>);
}
const answer = () => screen.findByTestId("outing-answer");

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("taiwan-air-lab:my-county", "甲市");
});
afterEach(cleanup);

describe("hours to go out for the chosen county", () => {
  it("names the best window, marks it in the strip and remembers the choices", async () => {
    show([90, 80, 60, 40, 95, 96]);
    expect(await answer()).toHaveTextContent("今天早上 10:00–12:00 最適合，AQI 最高約 60。");
    expect(document.querySelectorAll(".cell[data-outing]")).toHaveLength(2);
    fireEvent.click(screen.getByLabelText("1 小時"));
    expect(await answer()).toHaveTextContent("今天中午 11:00–12:00 最適合，AQI 最高約 40。");
    cleanup();
    show([90, 80, 60, 40, 95, 96]);
    expect(await screen.findByLabelText("1 小時")).toBeChecked();
  });

  it("says so when every window is over the limit, and which one is least bad", async () => {
    show([140, 130, 120, 160]);
    expect(await answer()).toHaveTextContent("接下來 4 小時的白天連續 2 小時都超過 AQI 100。相對最低的是今天早上 09:00–11:00，最高約 130。");
    // The same hours are fine for the general limit.
    fireEvent.click(screen.getByLabelText("一般人"));
    expect(await answer()).toHaveTextContent("今天早上 09:00–11:00 最適合，AQI 最高約 130。");
  });

  it("does not guess when hours are missing or only the night is left", async () => {
    show([20, null, 30, null]);
    expect(await answer()).toHaveTextContent("沒有數值完整的白天連續 2 小時，可以改看全天。");
    fireEvent.click(screen.getByLabelText("全天"));
    expect(await answer()).toHaveTextContent("沒有數值完整的連續 2 小時，無法建議時段。");
    expect(document.querySelector(".cell[data-outing]")).toBeNull();
  });

  it("gives no suggestion from a snapshot older than a day", async () => {
    show(Array(40).fill(20), NOW + 24 * 3_600_000);
    expect(await screen.findByTestId("county-answer")).toHaveTextContent("資料已超過一天，不顯示預報");
    expect(screen.queryByTestId("outing-answer")).toBeNull();
  });

  it("looks at most 24 hours ahead", async () => {
    show([...Array(24).fill(60), 5, 5]);
    expect(await answer()).toHaveTextContent("最高約 60。");
    expect(document.querySelectorAll(".strip .cell")).toHaveLength(24);
  });
});
