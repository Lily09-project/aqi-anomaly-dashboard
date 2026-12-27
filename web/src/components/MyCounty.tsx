import { useState } from "react";
import { useDataset } from "../app/hooks";
import { categoryOf } from "../lib/air";
import { cellId, countyCells, futureHours, nowFrame } from "../lib/airMap";
import { formatClock, formatHour, formatNumber, hoursSince, taiwanLocalTimestampMs, whenPhrase } from "../lib/format";
import { SAME_AQI } from "../lib/days";
import { MAX_PLACES, setPlace, useMyPlaces } from "../lib/myCounty";
import { bestOuting, outingTime } from "../lib/outing";
import { useOuting, type OutingPrefs } from "../lib/outingPrefs";
import { routeToHash } from "../lib/router";
import { vsYesterday, yesterdayShort, yesterdayText } from "../lib/yesterday";
import type { AirMap, Category, Overview } from "../lib/types";
import { AqiChip } from "./Aqi";
import { CommuteLine } from "./CommuteLine";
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

/** Everything this section says about one county, worked out from its grid cell. */
function countyAir(map: AirMap, county: string, threshold: number, prefs: OutingPrefs, nowMs: number) {
  const { cell } = countyCells(map).find((c) => c.name === county)!;
  const capturedMs = map.now ? taiwanLocalTimestampMs(map.now) : null;
  const old = capturedMs === null || nowMs - capturedMs >= OLD_AFTER_HOURS * 3_600_000;
  const hours = old ? [] : futureHours(map, cell, nowMs).slice(0, HOURS_AHEAD);
  return { county, cell, old, hours, now: cell.layers.aqi[nowFrame(map)] ?? null, yesterday: old ? null : vsYesterday(map, cell), outing: bestOuting(hours, prefs.hours, threshold, !prefs.allDay) };
}
type CountyAir = ReturnType<typeof countyAir>;

function HourStrip({ air: { county, hours, outing }, categories, axis }: { air: CountyAir; categories: Category[]; axis: boolean }) {
  const last = hours.length - 1;
  return (
    <div>
      <div className="strip" role="img" aria-label={`${county}未來 ${hours.length} 小時逐時 AQI：${hours.map((h) => `${formatClock(h.t)} ${formatNumber(h.value)}`).join("、")}`}>
        {hours.map((h) => <span key={h.t} className="cell" data-category={categoryOf(h.value, categories)?.key ?? "none"} data-outing={outing.best?.hours.includes(h.t) || undefined} />)}
      </div>
      {axis && last > 2 && (
        <div className="strip-hours" aria-hidden="true">
          {[0, Math.round(last / 3), Math.round((2 * last) / 3), last].map((i) => <span key={i}>{formatClock(hours[i]!.t)}</span>)}
        </div>
      )}
    </div>
  );
}

/** Which of the chosen places has the cleaner air right now, in one sentence. */
function placesAnswer(airs: readonly CountyAir[]): string {
  const known = airs.flatMap((air) => (air.now === null ? [] : [{ name: air.county, now: air.now }])).sort((a, b) => a.now - b.now);
  const best = known[0], worst = known.at(-1);
  if (!best || !worst || known.length < 2) return "現在沒有足夠的數值可以比較。";
  if (airs.some((air) => air.old)) return "資料已超過一天，只列出最近一筆，不比較。";
  if (airs.every((air) => air.cell === airs[0]!.cell)) return `${airs.map((air) => air.county).join("、")}在同一格，數值相同。`;
  return worst.now - best.now < SAME_AQI
    ? `現在幾個地方差不多，AQI 都在 ${formatNumber(best.now)} 上下。`
    : `現在${best.name}空氣最好，AQI ${formatNumber(best.now)}；${worst.name}最高，${formatNumber(worst.now)}。`;
}

/** The chosen places under each other, on the same hours. Pressing a name opens that county's details below. */
function Places({ airs, shown, categories, nowMs, onShow }: { airs: CountyAir[]; shown: string; categories: Category[]; nowMs: number; onShow: (county: string) => void }) {
  return (
    <>
      <p className="county-answer" data-testid="places-answer">{placesAnswer(airs)}</p>
      <ul className="places">
        {airs.map((air, i) => (
          <li key={air.county} data-testid="place">
            <button type="button" className="btn" aria-pressed={air.county === shown} onClick={() => onShow(air.county)}>{air.county}<span className="visually-hidden">，看細節</span></button>
            <p className="place-figure"><strong>{formatNumber(air.now)}</strong><AqiChip value={air.now} categories={categories} labelOnly />{air.yesterday && <small className="muted" data-testid="place-yesterday">{yesterdayShort(air.yesterday)}</small>}</p>
            {air.hours.length > 0 && <HourStrip air={air} categories={categories} axis={i === airs.length - 1} />}
            <p className="place-when">{air.outing.best ? <>{air.outing.within ? "適合出門" : "相對最低"} <span>{outingTime(air.outing.best, nowMs)}</span></> : "沒有可建議的時段"}</p>
          </li>
        ))}
      </ul>
    </>
  );
}

/** `listed` leaves out what the comparison above already shows. */
function CountyRow({ map, air, listed, categories, threshold, prefs, nowMs }: { map: AirMap; air: CountyAir; listed: boolean; categories: Category[]; threshold: number; prefs: OutingPrefs; nowMs: number }) {
  const { county, cell, old, hours, now, yesterday, outing } = air;
  const peak = hours.reduce<(typeof hours)[number] | null>((top, h) => (h.value !== null && (top === null || h.value > top.value!) ? h : top), null);
  const shared = cell.counties.filter((name) => name !== county);
  const last = hours.length - 1;
  const mapHref = routeToHash({ name: "map", cells: [cellId(cell)] });
  return (
    <>
      <p className="county-answer" data-testid="county-answer">
        {now === null ? `${county}目前沒有可用的 AQI。`
          : old ? `${county}的最近一筆 AQI 是 ${formatNumber(now)}，資料已超過一天，不顯示預報。`
            : !peak ? `${county}現在 AQI ${formatNumber(now)}。`
              : peak.value! > now ? `${county}現在 AQI ${formatNumber(now)}，${whenPhrase(peak.t, nowMs)}最高，約 ${formatNumber(peak.value)}。`
                : `${county}現在 AQI ${formatNumber(now)}，接下來 ${hours.length} 小時都不會更高。`}
        {yesterday && !listed && <span data-testid="county-yesterday">{yesterdayText(yesterday)}。</span>}
      </p>
      {!listed && (
        <div className="county-row">
          <div className="place-now">
            <span className="place-now-value">{formatNumber(now)}</span>
            <AqiChip value={now} categories={categories} labelOnly />
          </div>
          {last >= 0 && <HourStrip air={air} categories={categories} axis />}
          <a className="btn" href={mapHref}>在地圖上看</a>
        </div>
      )}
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
        {listed && <> <a href={mapHref}>在地圖上看{county}</a>。</>}
      </p>
    </>
  );
}

function PlacesView({ map, names, categories, thresholds, nowMs }: { map: AirMap; names: string[]; categories: Category[]; thresholds: Thresholds; nowMs: number }) {
  const prefs = useOuting();
  const [picked, setPicked] = useState<string | null>(null);
  const threshold = thresholds[prefs.group];
  const airs = names.map((name) => countyAir(map, name, threshold, prefs, nowMs));
  const shown = airs.find((air) => air.county === picked) ?? airs[0]!;
  const listed = airs.length > 1;
  return (
    <>
      {listed && <Places airs={airs} shown={shown.county} categories={categories} nowMs={nowMs} onShow={setPicked} />}
      <CountyRow map={map} air={shown} listed={listed} categories={categories} threshold={threshold} prefs={prefs} nowMs={nowMs} />
    </>
  );
}

const ORDER = ["你的縣市", "第 2 個縣市", "第 3 個縣市"];

/** "Your counties" on the overview: up to three, chosen once, remembered in this browser. */
export function MyCounty({ categories, thresholds, nowMs }: { categories: Category[]; thresholds: Thresholds; nowMs: number }) {
  const map = useDataset("map.json");
  const saved = useMyPlaces();
  // The overview works without the map file, so a failed load simply leaves this section out.
  if (map.status === "error" || (map.status === "ready" && (map.data.status === "unavailable" || !map.data.now))) return null;
  const names = map.status === "ready" ? countyCells(map.data).map((c) => c.name) : [];
  const loading = map.status !== "ready";
  // The places are shown by name while the map file loads, so the heading does not change height when it arrives.
  const chosen = loading ? saved : saved.filter((name) => names.includes(name));
  const slots = Math.min(chosen.length + 1, MAX_PLACES);
  return (
    <section className={`my-county${chosen.length && loading ? " is-loading" : ""}`} data-places={chosen.length} aria-labelledby="my-county-title" aria-busy={loading}>
      <div className="my-county-head">
        <h2 id="my-county-title">{chosen.length > 1 ? "常去的地方" : "你的縣市"}</h2>
        <div className="my-county-pick">
          {!chosen.length && <span>選好就告訴你幾點適合出門，並記在這個瀏覽器</span>}
          {ORDER.slice(0, slots).map((label, i) => (
            <select key={label} className="input" aria-label={label} value={chosen[i] ?? ""} disabled={loading} onChange={(event) => setPlace(i, event.target.value || null, chosen)}>
              <option value="">{chosen[i] ? "不顯示" : i ? "再加一個縣市" : "選擇縣市"}</option>
              {(loading ? chosen.slice(i, i + 1) : names).filter((name) => name === chosen[i] || !chosen.includes(name)).map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          ))}
        </div>
      </div>
      {!chosen.length && <p className="muted small">還沒決定去哪？<a href={routeToHash({ name: "days" })}>看 22 縣市哪裡空氣最好</a></p>}
      {map.status === "ready" && chosen.length > 0 && <PlacesView map={map.data} names={chosen} categories={categories} thresholds={thresholds} nowMs={nowMs} />}
      <CommuteLine map={map.status === "ready" ? map.data : null} old={map.status === "ready" && (hoursSince(map.data.now ?? "", nowMs) ?? Infinity) >= OLD_AFTER_HOURS} categories={categories} nowMs={nowMs} />
    </section>
  );
}
