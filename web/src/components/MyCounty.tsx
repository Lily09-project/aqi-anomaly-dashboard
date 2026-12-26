import { useDataset } from "../app/hooks";
import { categoryOf } from "../lib/air";
import { cellId, countyCells, futureHours, nowFrame } from "../lib/airMap";
import { formatClock, formatHour, formatNumber, taiwanLocalTimestampMs, whenPhrase } from "../lib/format";
import { setMyCounty, useMyCounty } from "../lib/myCounty";
import { bestOuting } from "../lib/outing";
import { useOuting } from "../lib/outingPrefs";
import { routeToHash } from "../lib/router";
import type { AirMap, Category, Overview } from "../lib/types";
import { AqiChip } from "./Aqi";
import { Outing, outingAnswer } from "./Outing";
import { SaveImage } from "./SaveImage";
import "./MyCounty.css";

/** After this long the map's "now" says nothing about the present. */
const OLD_AFTER_HOURS = 24;
/** The furthest ahead this section looks. */
const HOURS_AHEAD = 24;

type Thresholds = Overview["planner_thresholds"];

/** The next hours as bars, for the saved picture; the page itself shows them as a strip. */
function HoursPicture({ hours, categories, best }: { hours: { t: string; value: number | null }[]; categories: Category[]; best: string[] }) {
  const top = Math.max(100, ...hours.map((h) => h.value ?? 0));
  const step = 440 / hours.length;
  return (
    <svg className="county-picture" data-share viewBox="0 0 440 170" width="440" height="170">
      {hours.map((h, i) => {
        const height = h.value === null ? 0 : (110 * h.value) / top;
        const marked = best.includes(h.t);
        return (
          <g key={h.t}>
            <rect data-category={categoryOf(h.value, categories)?.key ?? "none"} x={i * step + 1.5} y={130 - height} width={step - 3} height={height} />
            {marked && <rect className="county-picture-best" x={i * step} y={134} width={step} height={5} />}
            {marked && best[0] === h.t && <text x={Math.min(i * step, 370)} y={130 - height - 8}>建議時段</text>}
            {i % 6 === 0 && <text x={i * step + 1.5} y={158}>{formatClock(h.t)}</text>}
          </g>
        );
      })}
    </svg>
  );
}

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
      {!old && last >= 0 && now !== null && (
        <SaveImage chart={<HoursPicture hours={hours} categories={categories} best={outing.best?.hours ?? []} />} card={{
          file: "aqi-today",
          kicker: `${county} · ${formatHour(map.now!)} 的預報`,
          title: outingAnswer(outing, prefs, threshold, hours.length, nowMs),
          figures: [
            { label: "現在 AQI", value: `${formatNumber(now)}${categoryOf(now, categories) ? `（${categoryOf(now, categories)!.label}）` : ""}` },
            ...(peak ? [{ label: `未來 ${hours.length} 小時最高`, value: `約 ${formatNumber(peak.value)}，${whenPhrase(peak.t, nowMs)}` }] : []),
          ],
          chartTitle: `未來 ${hours.length} 小時逐時 AQI`,
          note: "CAMS 模型對約 45 公里網格的預報，不是測站實測。預報會更新，出門前請再確認。",
        }} />
      )}
      <p className="muted small">
        CAMS 模型的估算與預報，一格約 45 公里{shared.length > 0 && `，和${shared.join("、")}同一格`}。與下方四個地點的本站預報是不同模型，數值可能不一致。
        {!old && <> <a href={routeToHash({ name: "days", county })}>看三天裡哪天最好</a>，或<a href={routeToHash({ name: "planner", a: county })}>和另一地找共同時段</a>。</>}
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
      {(map.status === "ready" ? !county : !saved) && <p className="muted small">還沒決定去哪？<a href={routeToHash({ name: "days" })}>看 22 縣市哪裡空氣最好</a></p>}
      {map.status === "ready" && county && <CountyRow map={map.data} county={county} categories={categories} thresholds={thresholds} nowMs={nowMs} />}
    </section>
  );
}
