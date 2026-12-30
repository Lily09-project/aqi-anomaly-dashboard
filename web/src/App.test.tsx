// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import page from "../index.html?raw";
import App from "./App";
import type { Loader } from "./lib/data";
import { forecastHistory } from "./lib/fixtures/forecastHistory";
import type { DataFiles, Overview, Propagation, Provenance, Station } from "./lib/types";
import { HOME_TITLE } from "./routes/Home";
// Loaded here so that the lazy parts of the overview are ready at once, however busy the machine is.
import "./routes/HomeSections";
import "./routes/Accuracy";
import "./routes/Planner";
import "./routes/Propagation";

const CATEGORIES = [
  { upper: 50, key: "good", label: "良好" },
  { upper: 100, key: "moderate", label: "普通" },
  { upper: 500, key: "unhealthy", label: "不健康" },
];

const hour = (h: number) => `2026-10-21T${String(h).padStart(2, "0")}:00:00`;

function station(name: string, aqi: number, rise: number, coordinates: { latitude: number | null; longitude: number | null }): Station {
  return {
    station: name,
    county: "測試縣",
    ...coordinates,
    coordinate_source: "test",
    aqi,
    pm25: 10,
    pm10: 20,
    o3: 30,
    wind_speed: 2,
    category: "moderate",
    category_label: "普通",
    history: [],
    forecast: Array.from({ length: 12 }, (_, h) => ({ h: h + 1, t: hour(h), p10: aqi - 5, p50: aqi + rise * h, p90: aqi + 10 + rise * h })),
  };
}

function datasets(stations: Station[]): Partial<DataFiles> {
  const overview: Overview = { latest: "2026-10-20T23:00", stations, categories: CATEGORIES, planner_thresholds: { sensitive: 50, general: 100 } };
  const propagation: Propagation = {
    max_lag: 12,
    min_correlation: 0.3,
    links: [],
    nearest_upstream: {},
    matrix: {},
    episode: { start: hour(0), end: hour(5), times: Array.from({ length: 6 }, (_, h) => hour(h)), aqi: { [stations[0]!.station]: [50, 60, 70, 80, 90, 100] } },
    ground_truth: null,
  };
  const provenance = {
    data_source: "test",
    is_simulated: true,
    provider: null,
    seed: 1,
    range: { start: hour(0), end: hour(5) },
    stations: stations.length,
    rows: 1,
    completeness: 1,
    input_sha256: null,
    schema_sha256: null,
    injected_events_file: null,
    sources: [],
  } satisfies Provenance;
  return { "overview.json": overview, "propagation.json": propagation, "provenance.json": provenance };
}

function fakeLoader(files: Partial<DataFiles>): Loader {
  return {
    load: (name) => (name in files ? Promise.resolve(files[name]!) : Promise.reject(new Error(`missing ${name}`))),
    manifest: () => Promise.resolve({ schema_version: "2.0", files: Object.fromEntries(Object.keys(files).map((name) => [name, "hash"])) }),
    peek: () => undefined,
    verifiedFiles: () => [],
    subscribe: () => () => undefined,
    hasDeploymentChanged: () => false,
  } as Loader;
}

const TWO_STATIONS = [
  station("甲測站", 80, 0, { latitude: 25.05, longitude: 121.5 }),
  station("乙測站", 40, 5, { latitude: null, longitude: null }),
];

beforeEach(() => {
  window.scrollTo = vi.fn() as typeof window.scrollTo;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  window.history.replaceState(null, "", "#/");
});

describe("home forecast outlook", () => {
  // The home page loads these in separate files; the first import can outlast findBy's second on a busy machine.
  beforeAll(() => Promise.all([import("./routes/HomeSections"), import("./components/charts")]));

  it("uses only forecast hours that have not started yet and tolerates unknown coordinates", async () => {
    // 03:30 Taiwan time: hours 00–03 have started, so the next six are 04–09.
    vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-10-21T03:30:00+08:00") });
    window.history.replaceState(null, "", "#/");
    await act(async () => { render(<App loader={fakeLoader(datasets(TWO_STATIONS))} />); });
    const rising = await screen.findByText("未來 6 小時預估上升最多");
    // 乙: median at 09:00 is 40 + 5 × 9 = 85, a rise of +45 over the current 40.
    expect(rising.closest("a")).toHaveTextContent("乙測站（+45）");
    expect(screen.getByRole("row", { name: /乙測站/ })).toHaveTextContent("—, —");
    expect(screen.queryByTestId("rising-insufficient")).toBeNull();
    // The card keeps its 24-hour name and says how many hours are still ahead.
    expect(screen.getByRole("heading", { name: /現在.*未來 24 小時/ })).toBeInTheDocument();
    expect(screen.getByTestId("outlook-remaining")).toHaveTextContent("目前還剩 8 小時");
    // The hero gives judges and first-time visitors one obvious place to start.
    const start = screen.getByRole("link", { name: /^查看.+預報$/ });
    expect(start.getAttribute("href")).toMatch(/^#\/station\//);
    expect(screen.getByRole("heading", { name: "接著可以看" })).toBeInTheDocument();
  });

  it("names the coming peak in the headline, or says that now is the highest", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-10-21T03:30:00+08:00") });
    window.history.replaceState(null, "", "#/");
    const { unmount } = render(<App loader={fakeLoader(datasets([station("升測站", 40, 5, { latitude: null, longitude: null })]))} />);
    expect(await screen.findByTestId("hero-answer")).toHaveTextContent("升的 AQI，今天中午最高");
    unmount();
    // Already above every remaining forecast hour: the page must not announce a later peak.
    render(<App loader={fakeLoader(datasets([station("降測站", 300, -1, { latitude: null, longitude: null })]))} />);
    expect(await screen.findByTestId("hero-answer")).toHaveTextContent("降的 AQI，現在最高");
    expect(document.querySelector(".hero-value")).toHaveTextContent("300");
  });

  it("keeps the words index.html paints first until the data arrives", async () => {
    const boot = new DOMParser().parseFromString(page, "text/html").querySelector('.boot[data-for="home"] .hero-text')!;
    render(<App loader={{ ...fakeLoader({}), load: () => new Promise(() => undefined) } as Loader} />);
    const waiting = document.querySelector("main .hero-text")!;
    const words = (root: Element) => [...root.children].map((el) => [el.tagName, el.className, el.getAttribute("role"), el.textContent]);
    expect(words(boot)).toEqual(words(waiting));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(HOME_TITLE);
  });

  const missing = { ...TWO_STATIONS[1]!, aqi: null, category: "unknown", category_label: "無資料", forecast_input_filled: true };

  it("keeps forecasts for missing AQI but ranks only known readings, including zero", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-10-21T03:30:00+08:00") });
    const zero = station("零測站", 0, 1, { latitude: null, longitude: null });
    await act(async () => { render(<App loader={fakeLoader(datasets([missing, zero]))} />); });
    const rising = await screen.findByText("未來 6 小時預估上升最多");
    expect(rising.closest("a")).toHaveTextContent("零測站（+9）");
    expect(screen.getByText("目前最高").closest("a")).toHaveTextContent("零測站");
    expect(screen.getByRole("link", { name: "查看乙預報" })).toBeInTheDocument();
  });

  it("explains missing baselines when forecasts still cover six hours", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-10-21T03:30:00+08:00") });
    await act(async () => { render(<App loader={fakeLoader(datasets([missing]))} />); });
    expect(await screen.findByTestId("rising-insufficient")).toHaveTextContent("缺少目前 AQI");
    expect(screen.queryByText("目前最高")).toBeNull();
  });

  it("says when fewer than six future forecast hours remain", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-10-21T07:30:00+08:00") });
    window.history.replaceState(null, "", "#/");
    await act(async () => { render(<App loader={fakeLoader(datasets(TWO_STATIONS))} />); });
    expect(await screen.findByTestId("rising-insufficient")).toHaveTextContent("未來預報不足 6 小時");
    expect(screen.getByTestId("outlook-remaining")).toHaveTextContent("預報時數不足");
    expect(screen.getAllByText(/未來預報不足 6 小時/).length).toBeGreaterThan(1);
  });
});

describe("two-location planner", () => {
  const at = () => vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-10-20T23:30:00+08:00") });

  it("marks exhausted forecasts as expired and suppresses recommendations", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-10-21T12:00:00+08:00") });
    window.history.replaceState(null, "", "#/planner");
    await act(async () => { render(<App loader={fakeLoader(datasets(TWO_STATIONS))} />); });
    expect(await screen.findByText("預報已過期，暫停提供共同時段", { exact: true })).toBeInTheDocument();
    expect(screen.queryByTestId("first-window")).toBeNull();
    expect(screen.queryByRole("button", { name: "下載共同時段 CSV" })).toBeNull();
  });

  it("lays out the page header, a chart of both forecasts and a compact window list", async () => {
    at();
    window.history.replaceState(null, "", "#/planner?a=%E7%94%B2%E6%B8%AC%E7%AB%99&b=%E4%B9%99%E6%B8%AC%E7%AB%99&hours=1&threshold=100");
    await act(async () => { render(<App loader={fakeLoader(datasets(TWO_STATIONS))} />); });
    expect(await screen.findByTestId("first-window")).toHaveTextContent("10/21 00:00–01:00");
    expect(screen.getByRole("heading", { level: 1, name: "兩地出門規劃" })).toBeInTheDocument();
    expect(document.querySelector(".page-head .lede")).not.toBeNull();
    expect(screen.getByTestId("planner-summary")).toHaveTextContent("有 12 個連續 1 小時的時段");
    expect(screen.getByTestId("planner-hourly-table").querySelectorAll("tbody tr")).toHaveLength(12);
    const list = screen.getByTestId("planner-windows-table");
    expect(list.querySelectorAll("tbody tr")).toHaveLength(6);
    fireEvent.click(screen.getByRole("button", { name: "顯示全部 12 個時段" }));
    expect(list.querySelectorAll("tbody tr")).toHaveLength(12);
    expect(screen.getByRole("button", { name: "只顯示前 6 個" })).toHaveAttribute("aria-expanded", "true");
    // The hourly P50 and P10–P90 of the earliest window stay one click away.
    expect(screen.getByText("查看最早時段的逐時預測")).toBeInTheDocument();

    // Control changes replace the history entry; the upper-bound rule drops the hours where 乙's P90 exceeds 100.
    const replace = vi.spyOn(window.history, "replaceState");
    fireEvent.change(screen.getByLabelText("判讀條件"), { target: { value: "upper" } });
    expect(replace).toHaveBeenCalledWith(null, "", expect.stringContaining("rule=upper"));
    expect(screen.getByTestId("planner-summary")).toHaveTextContent("有 11 個連續 1 小時的時段");
    replace.mockRestore();
  });

  it("swaps A and B instead of comparing a location with itself, and warns about a same-location link", async () => {
    at();
    window.history.replaceState(null, "", "#/planner?a=%E7%94%B2%E6%B8%AC%E7%AB%99&b=%E7%94%B2%E6%B8%AC%E7%AB%99");
    render(<App loader={fakeLoader(datasets(TWO_STATIONS))} />);
    expect(await screen.findByTestId("same-location")).toHaveTextContent("都是「甲測站」");
    expect(screen.queryByRole("button", { name: "下載共同時段 CSV" })).toBeNull();

    window.history.replaceState(null, "", "#/planner?a=%E7%94%B2%E6%B8%AC%E7%AB%99&b=%E4%B9%99%E6%B8%AC%E7%AB%99");
    act(() => window.dispatchEvent(new HashChangeEvent("hashchange")));
    fireEvent.change(screen.getByLabelText("地點 A"), { target: { value: "乙測站" } });
    expect(screen.getByLabelText("地點 A")).toHaveValue("乙測站");
    expect(screen.getByLabelText("地點 B")).toHaveValue("甲測站");
    expect(screen.queryByTestId("same-location")).toBeNull();
  });
});

describe("error boundary", () => {
  it("shows the error state inside the shell instead of unmounting the site", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const broken = { ...TWO_STATIONS[0]!, forecast: undefined } as unknown as Station;
    window.history.replaceState(null, "", "#/");
    render(<App loader={fakeLoader(datasets([broken]))} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("無法顯示這個頁面");
    expect(screen.getByRole("navigation", { name: "主要頁面" })).toBeInTheDocument();
  });
});

describe("propagation replay and the URL", () => {
  it("re-syncs from external URL changes and writes the frame only when playback stops", async () => {
    window.history.replaceState(null, "", "#/propagation?frame=2");
    await act(async () => { render(<App loader={fakeLoader(datasets(TWO_STATIONS))} />); });
    const slider = await screen.findByRole("slider");
    expect(slider).toHaveValue("2");

    act(() => {
      window.history.replaceState(null, "", "#/propagation");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(slider).toHaveValue("0");

    const replace = vi.spyOn(window.history, "replaceState");
    fireEvent.click(screen.getByRole("button", { name: "播放" }));
    await act(() => new Promise((resolve) => setTimeout(resolve, 1000)));
    expect(Number((slider as HTMLInputElement).value)).toBeGreaterThan(0);
    expect(replace).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "暫停" }));
    const paused = (slider as HTMLInputElement).value;
    expect(replace).toHaveBeenCalledTimes(1);
    expect(window.location.hash).toBe(`#/propagation?frame=${paused}`);
  });
});

describe("stale model data", () => {
  const modelled = (stations: Station[]) => {
    const files = datasets(stations);
    return { ...files, "provenance.json": { ...files["provenance.json"]!, is_simulated: false, is_model_estimate: true } };
  };

  it("shows the data age and warns once the scheduled refreshes have been missed", async () => {
    // Data time 2026-10-20 23:00; 31 hours later.
    vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-10-22T06:30:00+08:00") });
    window.history.replaceState(null, "", "#/");
    render(<App loader={fakeLoader(modelled(TWO_STATIONS))} />);
    expect(await screen.findByTestId("stale-notice")).toHaveTextContent("約 31 小時前");
    expect(screen.getByText(/資料時間 10\/20 23:00（約 31 小時前）/)).toBeInTheDocument();
  });

  it("stays quiet while the snapshot is fresh", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-10-21T01:10:00+08:00") });
    window.history.replaceState(null, "", "#/");
    render(<App loader={fakeLoader(modelled(TWO_STATIONS))} />);
    expect(await screen.findByText(/約 2 小時前/)).toBeInTheDocument();
    expect(screen.queryByTestId("stale-notice")).toBeNull();
  });
});

describe("not-found page", () => {
  it("has its own h1 and document title instead of keeping the previous page's", async () => {
    window.history.replaceState(null, "", "#/nope");
    document.title = "資料可信度｜Taiwan Air Lab";
    render(<App loader={fakeLoader(datasets(TWO_STATIONS))} />);
    expect(await screen.findByRole("heading", { level: 1, name: "找不到這個頁面" })).toBeInTheDocument();
    expect(document.title).toBe("找不到這個頁面｜Taiwan Air Lab");
    expect(screen.getByRole("link", { name: "回到空品總覽" })).toHaveAttribute("href", "#/");
  });
});

describe("forecast accuracy page", () => {
  const open = (history?: DataFiles["forecast-history.json"]) => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2027-02-01T00:00:00+08:00") });
    window.history.replaceState(null, "", "#/accuracy");
    render(<App loader={fakeLoader({ ...datasets(TWO_STATIONS), ...(history && { "forecast-history.json": history }) })} />);
  };
  const truth = (h: number) => 60 + (h % 24);

  it("explains a build without an archive instead of failing", async () => {
    open();
    expect(await screen.findByTestId("accuracy-answer")).toHaveTextContent("這個版本沒有附上預報存檔，無法對照。");
    expect(screen.getByText("這個版本沒有預報存檔")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("holds back the conclusion while forecasts are still few, and marks the figures as preliminary", async () => {
    open(forecastHistory({ count: 3, start: "2026-12-25T06:00", truth, forecast: () => 60, stations: ["甲", "乙"] }));
    expect(await screen.findByTestId("accuracy-answer")).toHaveTextContent("還在累積，目前 3 份、144 筆可對照，還不能下結論。");
    expect(screen.getByTestId("accuracy-progress")).toHaveTextContent("3 / 28 份");
    expect(screen.getByTestId("accuracy-progress")).toHaveTextContent("1 / 7 天");
    expect(screen.getByText("初步數字")).toBeInTheDocument();
    expect(screen.getByText(/不是測站實測/)).toBeInTheDocument();
    expect(screen.getByTestId("lead-table").querySelectorAll("tbody tr")).toHaveLength(3);
  });

  it("switches to the conclusion by itself once 28 forecasts over 7 days can be checked", async () => {
    open(forecastHistory({ count: 30, start: "2026-12-25T06:00", truth, forecast: (lead, origin) => truth(origin + lead) + 2 }));
    expect(await screen.findByTestId("accuracy-answer")).toHaveTextContent("預報比「維持現狀」準，24 小時內都是。");
    expect(screen.queryByTestId("accuracy-progress")).toBeNull();
    expect(screen.queryByText("初步數字")).toBeNull();
    expect(screen.getByTestId("lead-table")).toHaveTextContent("2.00");
  });
});
