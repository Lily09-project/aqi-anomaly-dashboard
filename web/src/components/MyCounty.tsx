import { useDataset } from "../app/hooks";
import { categoryOf } from "../lib/air";
import { cellId, countyCells, futureHours, nowFrame } from "../lib/airMap";
import { formatClock, formatNumber, taiwanLocalTimestampMs, whenPhrase } from "../lib/format";
import { setMyCounty, useMyCounty } from "../lib/myCounty";
import { bestOuting } from "../lib/outing";
import { useOuting } from "../lib/outingPrefs";
import { routeToHash } from "../lib/router";
import type { AirMap, Category, Overview } from "../lib/types";
import { AqiChip } from "./Aqi";
import { Outing } from "./Outing";
import "./MyCounty.css";

/** After this long the map's "now" says nothing about the present. */
const OLD_AFTER_HOURS = 24;
/** The furthest ahead this section looks. */
const HOURS_AHEAD = 24;

type Thresholds = Overview["planner_thresholds"];

function CountyRow({ map, county, categories, thresholds, nowMs }: { map: AirMap; county: string; categories: Category[]; thresholds: Thresholds; nowMs: number }) {
  const prefs = useOuting();
  const { cell } = countyCells(map).find((c) => c.name === county)!;
  const frame = nowFrame(map);
  const now = cell.layers.aqi[frame] ?? null;
  const capturedMs = map.now ? taiwanLocalTimestampMs(map.now) : null;
  const old = capturedMs === null || nowMs - capturedMs >= OLD_AFTER_HOURS * 3_600_000;
  const hours = old ? [] : futureHours(map, cell, nowMs).slice(0, HOURS_AHEAD);
  const peak = hours.reduce<(typeof hours)[number] | null>((top, h) => (h.value !== null && (top === null || h.value > top.value!) ? h : top), null);
  const shared = cell.counties.filter((name) => name !== county);
  const last = hours.length - 1;
  const threshold = thresholds[prefs.group];
  const outing = bestOuting(hours, prefs.hours, threshold, !prefs.allDay);
  return (
    <>
      <p className="county-answer" data-testid="county-answer">
        {now === null ? `${county}目前沒有可用的 AQI。`
          : old ? `${county}的最近一筆 AQI 是 ${formatNumber(now)}，資料已超過一天，不顯示預報。`
            : !peak ? `${county}現在 AQI ${formatNumber(now)}。`
              : peak.value! > now ? `${county}現在 AQI ${formatNumber(now)}，${whenPhrase(peak.t, nowMs)}最高，約 ${formatNumber(peak.value)}。`
                : `${county}現在 AQI ${formatNumber(now)}，接下來 ${hours.length} 小時都不會更高。`}
      </p>
      <div className="county-row">
        <div className="place-now">
          <span className="place-now-value">{formatNumber(now)}</span>
          <AqiChip value={now} categories={categories} labelOnly />
        </div>
        {last >= 0 && (
          <div>
            <div className="strip" role="img" aria-label={`${county}未來 ${hours.length} 小時逐時 AQI：${hours.map((h) => `${formatClock(h.t)} ${formatNumber(h.value)}`).join("、")}`}>
              {hours.map((h) => <span key={h.t} className="cell" data-category={categoryOf(h.value, categories)?.key ?? "none"} data-outing={outing.best?.hours.includes(h.t) || undefined} />)}
            </div>
            {last > 2 && (
              <div className="strip-hours" aria-hidden="true">
                {[0, Math.round(last / 3), Math.round((2 * last) / 3), last].map((i) => <span key={i}>{formatClock(hours[i]!.t)}</span>)}
              </div>
            )}
          </div>
        )}
        <a className="btn" href={routeToHash({ name: "map", cells: [cellId(cell)] })}>在地圖上看</a>
      </div>
      {!old && <Outing result={outing} prefs={prefs} threshold={threshold} hoursLeft={hours.length} nowMs={nowMs} />}
      <p className="muted small">
        CAMS 模型的估算與預報，一格約 45 公里{shared.length > 0 && `，和${shared.join("、")}同一格`}。與下方四個地點的本站預報是不同模型，數值可能不一致。
      </p>
    </>
  );
}

/** "Your county" on the overview: chosen once, remembered in this browser. */
export function MyCounty({ categories, thresholds, nowMs }: { categories: Category[]; thresholds: Thresholds; nowMs: number }) {
  const map = useDataset("map.json");
  const saved = useMyCounty();
  // The overview works without the map file, so a failed load simply leaves this section out.
  if (map.status === "error" || (map.status === "ready" && (map.data.status === "unavailable" || !map.data.now))) return null;
  const names = map.status === "ready" ? countyCells(map.data).map((c) => c.name) : [];
  const county = saved && names.includes(saved) ? saved : null;
  return (
    <section className={`my-county${saved && map.status !== "ready" ? " is-loading" : ""}`} aria-labelledby="my-county-title" aria-busy={map.status !== "ready"}>
      <div className="my-county-head">
        <h2 id="my-county-title">你的縣市</h2>
        <label className="my-county-pick">
          <span className={county || (saved && map.status !== "ready") ? "visually-hidden" : undefined}>選好就告訴你幾點適合出門，並記在這個瀏覽器</span>
          <select className="input" aria-label="你的縣市" value={county ?? ""} disabled={names.length === 0} onChange={(event) => setMyCounty(event.target.value || null)}>
            <option value="">{county ? "不顯示" : "選擇縣市"}</option>
            {names.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
      </div>
      {map.status === "ready" && county && <CountyRow map={map.data} county={county} categories={categories} thresholds={thresholds} nowMs={nowMs} />}
    </section>
  );
}
