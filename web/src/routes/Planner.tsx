import { useState } from "react";
import { useDataset, useDocumentTitle, useNow, useRoute } from "../app/hooks";
import { Chapter, PageHead } from "../components/Chapter";
import { PAGE_ICON } from "../components/pageIcons";
import { ChartFrame, Legend, MultiLine, type LegendItem, type Series } from "../components/charts";
import { DataTime, StaleNotice } from "../components/Freshness";
import { SaveImage } from "../components/SaveImage";
import { ScrollRegion } from "../components/ScrollRegion";
import { EmptyState, Gate, Loading } from "../components/States";
import { calendarFile } from "../lib/calendar";
import { downloadText, toCsv } from "../lib/csv";
import { formatHour, formatNumber, formatSpan, taiwanLocalIso, taiwanLocalTimestampMs } from "../lib/format";
import { forecastStatus } from "../lib/forecastStatus";
import { futureForecast } from "../lib/air";
import { useMyCounty } from "../lib/myCounty";
import { countyPlaces, olderReading, sameCell, stationPlaces, type Place } from "../lib/places";
import type { Route } from "../lib/router";
import { includeLocation, rankWindows, sharedHours, sharedWindows, windowEnd, windowRuns, type SharedWindow } from "../lib/sharedWindows";
import type { Overview, Provenance, QuantileHour } from "../lib/types";
import "./Planner.css";

type PlannerRoute = Extract<Route, { name: "planner" }>;

/** Windows listed before 「顯示全部」; the chart above already shows every one of them. */
const SHOWN_WINDOWS = 6;

const show = (value: number) => formatNumber(value, 1);
const reading = (place: Place, hour: QuantileHour) => (place.range ? `${show(hour.p50)}（${show(hour.p10)}–${show(hour.p90)}）` : show(hour.p50));
const heading = (place: Place) => (place.range ? "P50（P10–P90）" : "預報");
/** "11/20 15:00–17:00": the end is the moment the window is over. */
const spanOf = (window: SharedWindow) => formatSpan(taiwanLocalIso(window.rows[0]!.time), taiwanLocalIso(windowEnd(window)));

/**
 * A date-time input that keeps what the user is typing. While any segment is empty the browser reports "" with
 * badInput set; committing that would clear the URL value and wipe the other segments mid-edit. Only a complete
 * value, or a field cleared on purpose, reaches the route.
 */
function DateTimeField({ value, onCommit }: { value: string | undefined; onCommit: (value: string | undefined) => void }) {
  const [draft, setDraft] = useState(value ?? "");
  const [shown, setShown] = useState(value);
  // The route changed from outside (clear button, back/forward): show the new value.
  if (value !== shown) {
    setShown(value);
    setDraft(value ?? "");
  }
  return (
    <input
      className="input"
      type="datetime-local"
      value={draft}
      onChange={(event) => {
        const next = event.target.value;
        setDraft(next);
        if (next) onCommit(next);
        else if (!event.target.validity.badInput) onCommit(undefined);
      }}
    />
  );
}

function PlannerView({ data, provenance, route }: { data: Overview; provenance: Provenance; route: PlannerRoute }) {
  const [, navigate] = useRoute();
  const now = useNow();
  const [ranked, setRanked] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [showAllThree, setShowAllThree] = useState(false);
  // On a phone the optional time limits start closed, so the answer is not pushed off the screen.
  const [rangeOpen] = useState(() => Boolean(route.from || route.until) || (window.matchMedia?.("(min-width: 641px)").matches ?? true));
  const map = useDataset("map.json");
  const myCounty = useMyCounty();
  const stations = stationPlaces(data, provenance);
  const counties = map.status === "ready" ? countyPlaces(map.data) : [];
  const places = [...stations, ...counties];
  const find = (name: string | null | undefined) => places.find((place) => place.name === name);
  // The grid file only matters to a county, so the four locations never wait for it.
  const wanted = [route.a ?? myCounty, route.b, route.c].filter((name): name is string => Boolean(name));
  if (map.status === "loading" && wanted.some((name) => !find(name))) return <Loading label="縣市預報載入中" />;
  const a = find(route.a) ?? (route.a ? undefined : find(myCounty)) ?? stations[0];
  // A county starts against another county elsewhere, not against the four locations' own model of the same place.
  const b = find(route.b) ?? (a && counties.includes(a) ? counties.find((place) => place.cell !== a.cell) : undefined) ?? places.find((place) => place !== a) ?? a;
  if (!a || !b) return <EmptyState title="沒有可比較的地點" />;
  const missing = [route.a, route.b].filter((name): name is string => Boolean(name) && !find(name));
  // The grid gives one value an hour, so a comparison with a county has no upper bound to test.
  const range = a.range && b.range;
  const conservative = range && route.conservative === true;
  const latest = olderReading(a, b);
  const hours = route.hours ?? 2;
  const threshold = route.threshold ?? data.planner_thresholds.sensitive;
  const rule = !range ? "預報不超過門檻" : conservative ? "區間上界（P90）也不超過門檻" : "點預測（P50）不超過門檻";
  // Control changes rewrite the current entry, so Back leaves the page instead of undoing one select at a time.
  const update = (patch: Partial<PlannerRoute>) =>
    navigate({ ...route, a: a.name, b: b.name, hours, threshold, ...patch }, { replace: true });
  // Picking the other side's location swaps the two, so A and B never end up the same.
  const pickA = (value: string) => update({ a: value, b: value === b.name ? a.name : b.name });
  const pickB = (value: string) => update({ b: value, a: value === a.name ? b.name : a.name });
  const same = a.name === b.name;
  const available = Math.max(futureForecast(a.forecast, now).length, futureForecast(b.forecast, now).length);
  const status = forecastStatus(latest, now, a.live || b.live, available, hours);
  const usable = status.state !== "expired" && !same;
  const from = route.from ? taiwanLocalTimestampMs(route.from) : null;
  const until = route.until ? taiwanLocalTimestampMs(route.until) : null;
  const rangeActive = from !== null || until !== null;
  const reversed = from !== null && until !== null && from >= until;
  const startAt = Math.max(now, from ?? now);
  const withinRange = (time: number) => until === null || time <= until;
  const timeline = usable && !reversed ? sharedHours(a.forecast, b.forecast, startAt).filter(row => withinRange(row.time + 3_600_000)) : [];
  const candidates = usable && !reversed
    ? sharedWindows(a.forecast, b.forecast, hours, Number.MAX_VALUE, startAt).filter(window => withinRange(windowEnd(window))) : [];
  const windows = candidates.filter(window => (conservative ? window.upper : window.highest) <= threshold);
  const first = windows[0];
  const hasForecast = candidates.length > 0;
  const runs = windowRuns(timeline, windows);
  const coveredHours = runs.reduce((sum, [start, end]) => sum + end - start + 1, 0);
  const ordered = ranked ? rankWindows(windows, conservative) : windows;
  const listed = showAll ? ordered : ordered.slice(0, SHOWN_WINDOWS);
  const names = (list: Place[]) => list.map(({ name }) => <option key={name}>{name}</option>);
  const additional = places.filter(place => place !== a && place !== b && !sameCell(a, place) && !sameCell(b, place));
  const c = additional.find(place => place.name === route.c);
  const useUpper = conservative && c?.range === true;
  const extraStatus = c ? forecastStatus(c.latest, now, c.live, futureForecast(c.forecast, now).length, hours) : null;
  const extraWindows = c && extraStatus?.state !== "expired"
    ? includeLocation(c.range ? windows : candidates.filter(window => window.highest <= threshold), c.forecast, threshold, startAt, useUpper)
    : [];
  const options = (
    <>
      {counties.length > 0 && <optgroup label={`${counties.length} 個縣市`}>{names(counties)}</optgroup>}
      <optgroup label={`${stations.length} 個地點（附預測區間）`}>{names(stations)}</optgroup>
    </>
  );

  const download = () => {
    const columns = ["start_utc", "end_utc", "location_a", "location_b", "threshold", "rule", "highest_p50", "highest_p90", "data_time_taipei", "source"];
    const rows = ordered.map((window) => ({
      start_utc: new Date(window.rows[0]!.time).toISOString(),
      // Exclusive end: the moment the window is over, as shown on the page.
      end_utc: new Date(windowEnd(window)).toISOString(),
      location_a: a.name, location_b: b.name, threshold,
      rule: conservative ? "p90" : range ? "p50" : "point", highest_p50: window.highest, highest_p90: range ? window.upper : null,
      data_time_taipei: latest, source: range ? provenance.data_source : [a, b].map((place) => (place.range ? provenance.data_source : place.source)).filter((text, i, all) => all.indexOf(text) === i).join("；"),
    }));
    downloadText("aqi-shared-windows.csv", toCsv(columns, rows), "text/csv;charset=utf-8");
  };

  const downloadCalendar = (window: SharedWindow) => downloadText("aqi-window.ics", calendarFile({
    // Sorted: swapping A and B is still the same outing.
    key: [a.name, b.name].sort().join("+"),
    start: window.rows[0]!.time, end: windowEnd(window), stamp: now,
    title: `外出時段：${a.name}、${b.name}`,
    description: `${rule}（AQI ${threshold}）。${range ? `最高 P50 ${show(window.highest)}，最高 P90 ${show(window.upper)}` : `兩地最高 ${show(window.highest)}`}。\n資料時間 ${latest}。預報會更新，出門前請再確認。`,
  }), "text/calendar;charset=utf-8");

  const threeNames = c ? [a.name, b.name, c.name] : [];
  const threeRule = useUpper ? "P90" : "點預報";
  const threeLatest = c ? olderReading({ ...a, latest }, c) : latest;
  const threePeak = ({ window, peak }: (typeof extraWindows)[number]) => Math.max(peak, useUpper ? window.upper : window.highest);
  const top = c ? [...extraWindows].sort((x, y) => threePeak(x) - threePeak(y))[0] : undefined;
  const slot = c ? top?.window : rankWindows(windows, conservative)[0];
  const metric = (c ? useUpper : conservative) ? "p90" : "p50";
  const scores = slot ? [
    { name: a.name, peak: Math.max(...slot.rows.map(r => r.a[metric])) },
    { name: b.name, peak: Math.max(...slot.rows.map(r => r.b[metric])) },
    ...(c && top ? [{ name: c.name, peak: top.peak }] : []),
  ] : [];
  const minPeak = Math.min(...scores.map(s => s.peak));
  const downloadThree = () => downloadText("aqi-three-place-windows.csv", toCsv(
    ["start_utc", "end_utc", "location_a", "location_b", "location_c", "threshold", "rule", "peak", "data_time_taipei", "source"],
    extraWindows.map((entry) => ({
      start_utc: new Date(entry.window.rows[0]!.time).toISOString(), end_utc: new Date(windowEnd(entry.window)).toISOString(),
      location_a: a.name, location_b: b.name, location_c: c?.name, threshold, rule: useUpper ? "p90" : "point",
      peak: threePeak(entry), data_time_taipei: threeLatest,
      source: [...new Set([a.source, b.source, c?.source].filter(Boolean))].join("；"),
    })),
  ), "text/csv;charset=utf-8");
  const downloadThreeCalendar = (entry: (typeof extraWindows)[number]) => downloadText("aqi-three-place-window.ics", calendarFile({
    key: [...threeNames].sort().join("+"),
    start: entry.window.rows[0]!.time, end: windowEnd(entry.window), stamp: now,
    title: "外出時段：" + threeNames.join("、"),
    description: "三地最高 " + threeRule + " AQI " + show(threePeak(entry)) + "，門檻 " + threshold + "。\n資料時間 " + threeLatest + "。出門前請再確認預報。",
  }), "text/calendar;charset=utf-8");

  const series: Series[] = [
    { key: "a50", label: `${a.name}（A）${a.range ? "點預測 P50" : "預報"}`, values: timeline.map((row) => row.a.p50), tone: 1 },
    { key: "b50", label: `${b.name}（B）${b.range ? "點預測 P50" : "預報"}`, values: timeline.map((row) => row.b.p50), tone: 2 },
    ...(a.range ? [{ key: "a90", label: `A 區間上界 P90`, values: timeline.map((row) => row.a.p90), tone: 3 as const, thin: true }] : []),
    ...(b.range ? [{ key: "b90", label: `B 區間上界 P90`, values: timeline.map((row) => row.b.p90), tone: 4 as const, thin: true }] : []),
  ];
  const legend: LegendItem[] = [
    ...series.map(({ key, label, tone, thin }) => ({ key, label, tone, thin })),
    { key: "threshold", label: `AQI 門檻 ${threshold}`, mark: "threshold" },
    ...(runs.length ? [{ key: "window", label: `符合條件的連續 ${hours} 小時時段`, mark: "window" as const }] : []),
  ];
  // Start the axis a little below the lowest median so close lines stay apart; never below 0.
  const lowest = Math.min(...timeline.flatMap((row) => [row.a.p50, row.b.p50]), threshold);
  const yFloor = Math.max(0, Math.floor((lowest - 15) / 10) * 10);
  const chart = (height: number) => (
    <MultiLine
      series={series}
      labels={timeline.map(({ time }) => formatHour(taiwanLocalIso(time)))}
      windows={runs}
      reference={{ value: threshold, label: `門檻 ${threshold}` }}
      yMin={yFloor}
      height={height}
      format={(v) => String(v)}
    />
  );
  const covered = new Set(windows.flatMap((window) => window.rows.map((row) => row.time)));

  return (
    <div className="stack">
      <section className="card planner-form" aria-label="時段條件">
        <label className="field">
          <span className="label">地點 A</span>
          <select className="input" value={a.name} onChange={(e) => pickA(e.target.value)}>{options}</select>
        </label>
        <label className="field">
          <span className="label">地點 B</span>
          <select className="input" value={b.name} onChange={(e) => pickB(e.target.value)}>{options}</select>
        </label>
        <label className="field">
          <span className="label">連續時數</span>
          <select className="input" value={hours} onChange={(e) => update({ hours: Number(e.target.value) })}>
            {Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1} 小時</option>)}
          </select>
        </label>
        <label className="field">
          <span className="label">AQI 門檻</span>
          <select className="input" value={threshold} onChange={(e) => update({ threshold: Number(e.target.value) })}>
            {[...new Set([threshold, 50, 75, 100, 150, data.planner_thresholds.sensitive, data.planner_thresholds.general])].sort((x, y) => x - y).map((value) => <option key={value}>{value}</option>)}
          </select>
        </label>
        {range && (
          <label className="field planner-rule">
            <span className="label">判讀條件</span>
            <select className="input" value={conservative ? "upper" : "point"} onChange={(e) => update({ conservative: e.target.value === "upper" })}>
              <option value="point">點預測符合門檻</option>
              <option value="upper">區間上界也符合門檻</option>
            </select>
          </label>
        )}
        <p className="muted small planner-meta">
          <DataTime latest={latest} nowMs={now} /> · 台北時間{(a.live || b.live) && " · CAMS 模型網格估算"}
          {usable && slot && <span className="round-choice" data-testid="lowest-place">共同最高值最低的時段 {spanOf(slot)} · 此時段峰值最低地點 {scores.filter(s => s.peak === minPeak).map(s => s.name).join("、")}（{metric === "p90" ? "P90" : "點預報"} AQI {show(minPeak)}）</span>}
          {!same && (status.state === "expired" ? " · 預報已過期" : ` · 剩餘 ${timeline.length} 個共同預報小時`)}
          {!range && " · 縣市預報每小時只有一個數值，沒有預測區間"}
          {!same && a.range !== b.range && "；兩地用的是不同模型，數值可能有落差"}
        </p>
      </section>

      <details className="card planner-range" open={rangeOpen}>
        <summary>可活動的時間（選填，台北時間）</summary>
        <div className="planner-range-fields">
          <label className="field"><span className="label">最早開始</span>
            <DateTimeField value={route.from} onCommit={(value) => update({ from: value })} />
          </label>
          <label className="field"><span className="label">最晚結束</span>
            <DateTimeField value={route.until} onCommit={(value) => update({ until: value })} />
          </label>
          {rangeActive && <button className="btn" type="button" onClick={() => update({ from: undefined, until: undefined })}>清除時間限制</button>}
        </div>
        <p className="muted small">可只填一側。候選時段須完整落在指定範圍內。</p>
      </details>

      {(a.live || b.live) && <StaleNotice latest={latest} nowMs={now} />}
      {missing.length > 0 && <p className="notice" role="status">目前沒有「{missing.join("」、「")}」的預報，已改用{a.name}和{b.name}。</p>}
      {sameCell(a, b) && <p className="notice" role="status" data-testid="same-cell">{a.name}和{b.name}在同一個模型網格裡，預報完全相同，只能當成同一地看。</p>}

      {same ? (
        <p className="notice" role="status" data-testid="same-location">
          地點 A 與地點 B 都是「{a.name}」。請改選另一個地點，才能比較兩地的共同時段。
        </p>
      ) : status.state === "expired" ? (
        <EmptyState title="預報已過期，暫停提供共同時段"><p>下次資料更新後再查看兩地預報。</p></EmptyState>
      ) : reversed ? (
        <EmptyState title="最晚結束必須晚於最早開始" />
      ) : first ? (
        <Chapter
          title="最早符合門檻的時段"
          className="planner-first"
          testId="first-shared-window"
          liveTakeaway
          takeaway={
            <>
              <strong className="planner-first-time" data-testid="first-window">{spanOf(first)}</strong>
              <span className="planner-first-rule">台北時間 · {hours} 小時 · {rule}（AQI {threshold}）</span>
            </>
          }
          howTo={
            <p>
              {range ? "P50 為點預測。P90 為區間上界，判定較保守。預報有誤差。" : "縣市的數值是 CAMS 模型對整個網格的預報，不是當地測站實測。預報有誤差。"}
            </p>
          }
        >
          <dl className="planner-first-readings" aria-label="時段 AQI">
            <div>
              <dt>{range ? "最高點預測（P50）" : "兩地最高預報"}</dt>
              <dd><strong>{show(first.highest)}</strong><span>符合門檻</span></dd>
            </div>
            {range && (
              <div>
                <dt>最高區間上界（P90）</dt>
                <dd><strong>{show(first.upper)}</strong><span className={first.upper > threshold ? "planner-above" : undefined}>
                  {first.upper > threshold ? "上界超過門檻" : "上界符合門檻"}
                </span></dd>
              </div>
            )}
          </dl>
          <div className="planner-actions">
            <button className="btn planner-calendar" type="button" onClick={() => downloadCalendar(first)}>加入行事曆（.ics）</button>
            <SaveImage chart={<>{chart(240)}<Legend series={legend} /></>} card={{
              file: "aqi-planner",
              kicker: `兩地出門規劃 · ${a.name}和${b.name}`,
              title: `最早 ${spanOf(first)} 兩地都符合門檻`,
              figures: [
                { label: range ? "兩地最高點預測（P50）" : "兩地最高預報 AQI", value: show(first.highest) },
                ...(range ? [{ label: "兩地最高區間上界（P90）", value: show(first.upper) }] : []),
                { label: rule, value: `AQI ${threshold}，連續 ${hours} 小時` },
                { label: "資料時間（台北）", value: formatHour(latest) },
              ],
              chartTitle: "兩地逐時 AQI 預報",
              note: `${a.live || b.live ? "CAMS 模型對整個網格的估算，不是測站實測。" : ""}預報會更新，出門前請再確認。`,
            }} />
          </div>
          <details className="card planner-hours">
            <summary>查看最早時段的逐時預測</summary>
            <ScrollRegion label="最早時段的逐時預測">
              <table>
                <caption>{a.range || b.range ? "逐時 AQI 點預測（P50）與 80% 預測區間（P10–P90），台北時間" : "逐時 AQI 預報，台北時間"}</caption>
                <thead><tr><th scope="col">時間</th><th scope="col">{a.name}（A）</th><th scope="col">{b.name}（B）</th></tr></thead>
                <tbody>{first.rows.map(({ time, a: left, b: right }) => (
                  <tr key={time}>
                    <th scope="row">{formatHour(taiwanLocalIso(time))}</th>
                    <td className="num">{reading(a, left)}</td>
                    <td className="num">{reading(b, right)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </ScrollRegion>
          </details>
        </Chapter>
      ) : hasForecast ? (
        <EmptyState title="沒有符合門檻的共同時段"><p>可縮短時數、調整門檻或選擇其他地點；下方圖表標出兩地逐時預報與門檻。</p></EmptyState>
      ) : rangeActive && timeline.length > 0 ? (
        <EmptyState title="指定範圍內沒有足夠的連續預報"><p>可能有缺測或剩餘時數不足，可延長時間範圍或縮短活動時數。</p></EmptyState>
      ) : rangeActive ? (
        <EmptyState title="指定範圍內沒有共同預報資料"><p>可調整時間範圍，或清除時間限制以查看全部可用預報。</p></EmptyState>
      ) : (
        <EmptyState title="兩地共同預報時數不足"><p>可縮短時數或選擇其他地點。</p></EmptyState>
      )}

      {timeline.length > 0 && (
        <Chapter
          title="兩地逐時預報與符合的時段"
          liveTakeaway
          takeaway={
            windows.length ? (
              <span data-testid="planner-summary">
                接下來 {timeline.length} 個共同預報小時中，有 <strong>{windows.length}</strong> 個連續 {hours} 小時的時段符合「{rule}」，合計涵蓋 {coveredHours} 小時（綠色區塊）。
              </span>
            ) : (
              <span data-testid="planner-summary">
                接下來 {timeline.length} 個共同預報小時中，沒有連續 {hours} 小時能符合「{rule}」。
              </span>
            )
          }
        >
          <ChartFrame
            title={`${a.name}與${b.name}的逐時 AQI 預報${range ? "（P50 與 P90）" : ""}`}
            summary={`實線與虛線是兩地的${range ? "點預測 P50" : "預報"}${a.range || b.range ? "，細線是區間上界 P90" : ""}；紅色虛線是門檻 ${threshold}${runs.length ? `，綠色區塊是符合條件的時段，共 ${windows.length} 個` : "，沒有符合條件的時段"}。`}
            legend={<Legend series={legend} />}
            table={
              <table data-testid="planner-hourly-table">
                <thead>
                  <tr>
                    <th scope="col">時間</th>
                    <th scope="col">{a.name}（A）{heading(a)}</th>
                    <th scope="col">{b.name}（B）{heading(b)}</th>
                    <th scope="col">在符合的時段內</th>
                  </tr>
                </thead>
                <tbody>
                  {timeline.map(({ time, a: left, b: right }) => (
                    <tr key={time}>
                      <th scope="row">{formatHour(taiwanLocalIso(time))}</th>
                      <td className="num">{reading(a, left)}</td>
                      <td className="num">{reading(b, right)}</td>
                      <td>{covered.has(time) ? "是" : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            }
          >
            {chart(260)}
          </ChartFrame>

          {windows.length > 0 && (
            <div className="planner-windows">
              <label className="field">時段與匯出順序
                <select className="input" value={ranked ? "peak" : "time"} onChange={e => setRanked(e.target.value === "peak")}>
                  <option value="time">最早出發優先</option>
                  <option value="peak">兩地最高{range ? conservative ? " P90 " : " P50 " : "預報"}由低到高</option>
                </select>
              </label>
              {ranked && listed[0] && <p role="status">最低峰值時段為 {spanOf(listed[0])}，兩地最高{range ? conservative ? " P90 " : " P50 " : "預報"}為 {show(conservative ? listed[0].upper : listed[0].highest)}。同值時優先列出較早的時段。</p>}
              <div className="planner-windows-head">
                <h3>符合條件的時段（{windows.length}）</h3>
                <button className="btn" type="button" onClick={download}>下載共同時段 CSV</button>
              </div>
              <ScrollRegion label="符合條件的時段">
                <table data-testid="planner-windows-table">
                  <thead>
                    <tr>
                      <th scope="col">時段</th>
                      <th scope="col" className="num">{range ? "最高 P50" : "兩地最高預報"}</th>
                      {range && <><th scope="col" className="num">最高 P90</th><th scope="col">區間上界</th></>}
                    </tr>
                  </thead>
                  <tbody>
                    {listed.map((window) => (
                      <tr key={window.rows[0]!.time}>
                        <th scope="row">{spanOf(window)}</th>
                        <td className="num">{show(window.highest)}</td>
                        {range && (
                          <>
                            <td className="num">{show(window.upper)}</td>
                            <td>
                              {window.upper > threshold
                                ? <span className="tag" data-tone="warn">超過門檻</span>
                                : <span className="tag" data-tone="good">不超過門檻</span>}
                            </td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollRegion>
              {windows.length > SHOWN_WINDOWS && (
                <button className="btn planner-more" type="button" aria-expanded={showAll} onClick={() => setShowAll((value) => !value)}>
                  {showAll ? `只顯示前 ${SHOWN_WINDOWS} 個` : `顯示全部 ${windows.length} 個時段`}
                </button>
              )}
            </div>
          )}
        </Chapter>
      )}

      <details className="card" open={Boolean(route.c) || undefined}>
        <summary>加選第三個地點</summary>
        <p className="small muted">沿用上方的時間、時數和 AQI 門檻，另外計算三地同時符合的時段。</p>
        <label className="field">地點 C
          <select className="input" value={c?.name ?? ""} onChange={event => update({ c: event.target.value || undefined })}>
            <option value="">請選地點</option>{names(additional)}
          </select>
        </label>
        {route.c && !c && <p role="status">第三個地點已重複或目前無法使用。</p>}
        {c && (
          <>
            <p className="small muted">{c.name} · {c.source}。{useUpper ? "三地均以 P90 上界判讀。" : "三地均以點預報判讀。"}</p>
            {extraWindows.length ? (
              <>
              <button className="btn" type="button" onClick={downloadThree}>下載三地共同時段 CSV（{extraWindows.length} 筆）</button>
              <ScrollRegion label="三地共同時段">
                <table data-testid="three-place-windows">
                  <thead><tr><th scope="col">台北時間</th><th scope="col">三地最高 {threeRule}</th><th scope="col">行事曆</th></tr></thead>
                  <tbody>{(showAllThree ? extraWindows : extraWindows.slice(0, SHOWN_WINDOWS)).map((entry) => (
                    <tr key={entry.window.rows[0]!.time}><th scope="row">{spanOf(entry.window)}</th>
                      <td>{show(threePeak(entry))}</td>
                      <td><button className="btn" type="button" aria-label={"加入行事曆 " + spanOf(entry.window)} onClick={() => downloadThreeCalendar(entry)}>加入行事曆</button></td></tr>
                  ))}</tbody>
                </table>
              </ScrollRegion>
              {extraWindows.length > SHOWN_WINDOWS && <button type="button" className="btn" onClick={() => setShowAllThree(!showAllThree)}>
                {showAllThree ? "收合三地時段" : "顯示全部 " + extraWindows.length + " 個三地時段"}
              </button>}
              </>
            ) : <p role="status">目前沒有符合條件的三地共同時段，請確認預報仍有效並有重疊時段。</p>}
          </>
        )}
      </details>

      <details className="card">
        <summary>資料與判讀方式</summary>
        <p>一般條件檢查兩地每小時的點預測。較嚴格的條件也檢查預測區間上界，仍有預測誤差。時段寫成「開始–結束」，結束是該時段結束的時刻（例如 15:00–17:00 是 15 點與 16 點這兩個小時）；CSV 的 end_utc 也採同一規則。</p>
        <p>{a.name} · {a.source}<br />{b.name} · {b.source}</p>
      </details>
    </div>
  );
}

export default function Planner({ route }: { route: PlannerRoute }) {
  useDocumentTitle("兩地出門規劃");
  const data = useDataset("overview.json");
  const provenance = useDataset("provenance.json");
  return (
    <div className="page stack planner-page">
      <PageHead icon={PAGE_ICON.planner} kicker="出門規劃 · 兩地共同時段" title="兩地出門規劃">
        <p className="lede">22 縣市任選兩地，找出兩邊空氣都符合門檻的活動時段。</p>
      </PageHead>
      <Gate<[Overview, Provenance]> states={[data, provenance]}>
        {(overview, source) => <PlannerView data={overview} provenance={source} route={route} />}
      </Gate>
    </div>
  );
}
