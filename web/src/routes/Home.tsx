import { Fragment, useState, type CSSProperties, type ReactNode } from "react";
import { useDataset, useDocumentTitle, useNow } from "../app/hooks";
import { AqiChip, ScaleLegend } from "../components/Aqi";
import { ChartFrame, ForecastBand, TaiwanMap } from "../components/charts";
import { DataTime, StaleNotice } from "../components/Freshness";
import { Icon } from "../components/Icon";
import { ScrollRegion } from "../components/ScrollRegion";
import { Gate } from "../components/States";
import { categoryOf, futureForecast } from "../lib/air";
import { forecastStatus } from "../lib/forecastStatus";
import { useFavoriteStations } from "../lib/favoriteStations";
import { formatClock, formatHour, formatNumber, formatSigned, taiwanLocalTimestampMs } from "../lib/format";
import { routeToHash } from "../lib/router";
import type { Category, Overview, Propagation, Provenance, QuantileHour, Station } from "../lib/types";
import "./Home.css";

const shortName = (name: string) => name.replace(/(?:測站|網格)$/, "");

const NEXT_HOURS = 6;
/** Hours of history drawn before the forecast in the opening chart. */
const HERO_HISTORY = 24;

/** The next six forecast hours that have not started yet; null when fewer remain. */
function nextSix(forecast: QuantileHour[]): QuantileHour[] | null {
  const hours = forecast.slice(0, NEXT_HOURS);
  return hours.length === NEXT_HOURS ? hours : null;
}

/** Highest P90 in the next six hours: the "how bad could it get" number. */
const worstOf = (hours: QuantileHour[]) => Math.max(...hours.map((f) => f.p90));

/** Highest median forecast in the next six hours. */
const medianOf = (hours: QuantileHour[]) => Math.max(...hours.map((f) => f.p50));

const formatCoordinate = (value: number | null) => (value === null ? "—" : value.toFixed(3));

/** Hour of day from a Taiwan-local timestamp ("2026-11-08T21:00…" → 21). */
const hourOf = (iso: string) => Number(iso.slice(11, 13));

/** "明天下午": the day relative to now in Taiwan, then the part of the day. */
function whenPhrase(iso: string, nowMs: number): string {
  const day = (ms: number) => Math.floor((ms + 8 * 3_600_000) / 86_400_000);
  const ms = taiwanLocalTimestampMs(iso);
  if (ms === null) return formatHour(iso);
  const hour = hourOf(iso);
  const part = hour < 5 ? "凌晨" : hour < 11 ? "早上" : hour < 13 ? "中午" : hour < 18 ? "下午" : "晚上";
  return `${["今天", "明天"][day(ms) - day(nowMs)] ?? formatHour(iso).split(" ")[0]}${part}`;
}

interface Outlook {
  station: Station;
  future: QuantileHour[];
  peak: QuantileHour | null;
  peakIndex: number;
  /** Future hours whose median is above the sensitive-group threshold. */
  above: number;
}

function outlookOf(station: Station, future: QuantileHour[], threshold: number): Outlook {
  let peakIndex = -1;
  future.forEach((f, i) => {
    if (peakIndex < 0 || f.p50 > (future[peakIndex]?.p50 ?? -Infinity)) peakIndex = i;
  });
  return { station, future, peak: future[peakIndex] ?? null, peakIndex, above: future.filter((f) => f.p50 > threshold).length };
}

/** Ticks every three clock hours; midnight shows the date instead of the time. */
function tickLabel(iso: string): string {
  return hourOf(iso) === 0 ? formatHour(iso).split(" ")[0] ?? iso : formatClock(iso);
}

/** Highest P90 over the whole remaining forecast. */
const upperOf = (hours: QuantileHour[]) => (hours.length ? Math.max(...hours.map((f) => f.p90)) : null);

/** One row per location: now, the next 24 hours as a colour strip, and the figures behind it. */
function PlaceRows({ outlooks, categories, isModel, next }: { outlooks: Outlook[]; categories: Category[]; isModel: boolean; next: Map<string, QuantileHour[] | null> }) {
  return (
    <section className="places" aria-labelledby="places-title">
      <div className="places-head">
        <h2 id="places-title">{outlooks.length === 4 ? "四個地點" : `${outlooks.length} 個地點`}</h2>
        <p className="muted small">{outlooks.some(o => o.future.length) ? "色條每格 1 小時，從現在到預報結束" : "目前顯示最近一次資料快照"}</p>
      </div>
      <ul className="station-list">
        {outlooks.map((o) => {
          const now = categoryOf(o.station.aqi, categories);
          const last = o.future.length - 1;
          return (
            <li key={o.station.station}>
              <a className="station-card" href={routeToHash({ name: "station", station: o.station.station })}>
                <span className="station-name">
                  <strong>{o.station.station}</strong>
                  <span className="station-sub">{o.station.county}{isModel ? " · 模型格點" : ""}</span>
                </span>
                <span className="place-now">
                  <span className="visually-hidden">{o.future.length ? "現在 AQI" : "快照 AQI"}</span>
                  <span className="place-now-value">{formatNumber(o.station.aqi)}</span>
                  <span className="aqi-chip" data-category={now?.key ?? "none"}><small>{now?.label ?? o.station.category_label}</small></span>
                </span>
                <span className="place-ribbon">
                  <span className="strip" aria-hidden="true">
                    {o.future.map((f) => (
                      <span key={f.t} className="cell" data-category={categoryOf(f.p50, categories)?.key ?? "none"} />
                    ))}
                  </span>
                  {last > 2 && (
                    <span className="strip-hours" aria-hidden="true">
                      {[0, Math.round(last / 3), Math.round((2 * last) / 3), last].map((i) => <span key={i}>{formatClock(o.future[i]!.t)}</span>)}
                    </span>
                  )}
                  {!o.peak ? <span className="muted small">沒有未來預報</span> : !next.get(o.station.station) && <span className="muted small">未來預報不足 6 小時</span>}
                </span>
                <span className="place-fact">
                  <span>預報峰值</span>
                  <span><span className="place-peak-value">{o.peak ? formatNumber(o.peak.p50) : "—"}</span>{o.peak && <span className="muted small"> {formatClock(o.peak.t)}</span>}</span>
                </span>
                <span className="place-fact is-extra"><span>PM2.5</span><span>{formatNumber(o.station.pm25, 1)}</span></span>
                <span className="place-fact is-extra"><span>風速</span><span>{formatNumber(o.station.wind_speed, 1)} m/s</span></span>
                <span className="place-more" aria-hidden="true" />
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** "Now → next 24 hours" for every location: a heat map of hourly medians, peaks outlined. */
function OutlookBoard({ outlooks, worst, categories, threshold, isModel, source }: { outlooks: Outlook[]; worst?: Outlook; categories: Category[]; threshold: number; isModel: boolean; source: ReactNode }) {
  const longest = outlooks.reduce<Outlook | undefined>((top, o) => (!top || o.future.length > top.future.length ? o : top), undefined);
  const columns = longest?.future.length ?? 0;
  const exceeding = outlooks.filter((o) => o.above > 0);
  const worstCategory = worst?.peak ? categoryOf(worst.peak.p50, categories) : null;

  return (
    <details className="outlook card">
      <summary>
        <h2>
          逐時預報板：現在 <span aria-hidden="true">→</span>
          <span className="visually-hidden">到</span> 未來 24 小時
        </h2>
      </summary>
      <p className="outlook-takeaway" data-testid="outlook-takeaway">
          {worst?.peak ? (
            <>
              預報峰值：<strong>{worst.station.station}</strong> · {formatHour(worst.peak.t)} AQI {formatNumber(worst.peak.p50)}
              {worstCategory ? `（${worstCategory.label}）` : ""}。
              {exceeding.length > 0
                ? `有 ${exceeding.length} 個地點的 P50 超過敏感族群門檻 ${threshold}。`
                : `P50 均未超過敏感族群門檻 ${threshold}。`}
            </>
          ) : (
            "目前無可用預報時段。"
          )}
      </p>

      <ChartFrame
        interactive
        title={`各${isModel ? "模型格點" : "測站"}逐時預報`}
        summary={outlooks
          .map((o) => (o.peak ? `${o.station.station} 現在 ${formatNumber(o.station.aqi)}，未來最高 ${formatNumber(o.peak.p50)}（${formatHour(o.peak.t)}）` : `${o.station.station} 現在 ${formatNumber(o.station.aqi)}，沒有未來預報`))
          .join("；")}
        legend={
          <div className="outlook-legend">
            <ScaleLegend categories={categories} />
            <p className="muted small">格內數字為 P50（中位數），外框為各地點峰值；P10–P90 區間見資料表與地點頁。</p>
          </div>
        }
        table={
          <table data-testid="outlook-table">
            <thead>
              <tr>
                <th scope="col">時間</th>
                {outlooks.map((o) => (
                  <th scope="col" key={o.station.station}>
                    {shortName(o.station.station)} P50（P10–P90）
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(longest?.future ?? []).map((f, i) => (
                <tr key={f.t}>
                  <th scope="row">{formatHour(f.t)}</th>
                  {outlooks.map((o) => {
                    const hour = o.future[i];
                    return (
                      <td className="num" key={o.station.station}>
                        {hour ? `${formatNumber(hour.p50)}（${formatNumber(hour.p10)}–${formatNumber(hour.p90)}）` : "—"}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        }
      >
        {columns > 0 && (
          <ScrollRegion label="逐時預報板">
            <div className="board" style={{ "--hours": columns } as CSSProperties} aria-hidden="true">
              <span className="board-corner" />
              {(longest?.future ?? []).map((f, i) => (
                <span key={f.t} className="board-tick num">{hourOf(f.t) % 3 === 0 && i <= columns - 2 ? tickLabel(f.t) : ""}</span>
              ))}
              {outlooks.map((o) => (
                <Fragment key={o.station.station}>
                  <span className="board-name">{shortName(o.station.station)}</span>
                  {Array.from({ length: columns }, (_, i) => {
                    const f = o.future[i];
                    return f ? (
                      <span key={i} className={i === o.peakIndex ? "board-cell num is-peak" : "board-cell num"} data-category={categoryOf(f.p50, categories)?.key ?? "none"}>
                        {formatNumber(f.p50)}
                      </span>
                    ) : (
                      <span key={i} className="board-cell is-empty" />
                    );
                  })}
                </Fragment>
              ))}
            </div>
          </ScrollRegion>
        )}
      </ChartFrame>
      <p className="outlook-source small">{source}</p>
    </details>
  );
}

function Dashboard({ overview, propagation, provenance }: { overview: Overview; propagation: Propagation; provenance: Provenance }) {
  const nowMs = useNow();
  const stations = [...overview.stations].sort((a, b) => (b.aqi ?? -Infinity) - (a.aqi ?? -Infinity));
  const worst = stations.find(s => s.aqi !== null);
  const threshold = overview.planner_thresholds.sensitive;
  const isModel = provenance.is_model_estimate === true;
  const futureByStation = stations.map((station) => ({ station, future: futureForecast(station.forecast, nowMs) }));
  const status = forecastStatus(overview.latest, nowMs, isModel, Math.max(0, ...futureByStation.map(({ future }) => future.length)), NEXT_HOURS);
  const outlooks = futureByStation.map(({ station, future }) => outlookOf(station, status.stale ? [] : future, threshold));
  const worstOutlook = outlooks.reduce<Outlook | undefined>((top, o) => (o.peak && (!top?.peak || o.peak.p50 > top.peak.p50) ? o : top), undefined);
  const focusStation = worstOutlook?.station ?? worst;
  /** The forecast rises above the current value; otherwise now is the highest point and the headline says so. */
  const peakAhead = worstOutlook?.peak && !((worstOutlook.station.aqi ?? -Infinity) >= worstOutlook.peak.p50) ? worstOutlook.peak : null;
  const focusValue = peakAhead?.p50 ?? focusStation?.aqi ?? null;
  const focusUpper = worstOutlook ? upperOf(worstOutlook.future) : null;
  const focusCategory = categoryOf(focusValue, overview.categories);
  const focusForecast = focusStation?.forecast ?? [];
  const focusHistory = focusStation?.history.slice(-HERO_HISTORY) ?? [];
  const [mapQuery, setMapQuery] = useState("");
  const favoriteNames = useFavoriteStations();
  const normalize = (value: string) => value.normalize("NFKC").trim().replaceAll("臺", "台").toLowerCase();
  const query = normalize(mapQuery);
  const mapStations = overview.stations.filter(s => normalize([s.county, s.station, s.category_label].join(" ")).includes(query));
  const visible = new Set(mapStations.map(s => s.station));
  const mapRows = stations.filter(s => visible.has(s.station));
  const favorites = favoriteNames.flatMap(name => {
    const match = outlooks.find(outlook => outlook.station.station === name);
    return match ? [match] : [];
  });
  const next = new Map(outlooks.map(({ station, future }) => [station.station, nextSix(future)]));
  const risings = overview.stations.flatMap((s) => {
    const hours = next.get(s.station);
    return hours && s.aqi !== null ? [{ station: s, median: medianOf(hours), worst: worstOf(hours), rise: medianOf(hours) - s.aqi }] : [];
  });
  const hasSixHours = outlooks.some(o => next.get(o.station.station));
  const rising = risings.sort((a, b) => b.rise - a.rise)[0];
  const upstream = worst ? propagation.nearest_upstream[worst.station] : undefined;
  const upstreamStation = upstream ? overview.stations.find((s) => s.station === upstream.upstream) : undefined;

  return (
    <div className="home">
      <header className="hero">
        <div className="hero-text">
          <p className="hero-meta">
            <DataTime latest={overview.latest} nowMs={nowMs} /> · {isModel ? "CAMS 模型估算" : provenance.is_simulated ? "測試資料" : "公開資料快照"}
          </p>
          <h1>
            {focusStation ? (
              <>
                <span className="hero-line">{shortName(focusStation.station)}的 AQI，</span>
                <span className="hero-line">{peakAhead ? `${whenPhrase(peakAhead.t, nowMs)}最高` : worstOutlook ? "現在最高" : "在這份快照中最高"}</span>
              </>
            ) : "目前沒有 AQI 資料"}
          </h1>
          {focusStation && (
            <div className="hero-figure" data-category={focusCategory?.key ?? "none"}>
              <span className="hero-value">{formatNumber(focusValue)}</span>
              <div className="hero-facts">
                <AqiChip value={focusValue} categories={overview.categories} labelOnly />
                {worstOutlook?.peak && focusUpper !== null ? (
                  <>
                    <span>
                      {peakAhead
                        ? `${formatHour(peakAhead.t)} 達到高峰，現在 ${formatNumber(focusStation.aqi)}`
                        : `之後預報最高 ${formatNumber(worstOutlook.peak.p50)}（${formatHour(worstOutlook.peak.t)}）`}
                    </span>
                    <span>
                      預報區間上界最高 {formatNumber(focusUpper)}
                      {focusUpper > threshold ? `，可能超過敏感族群門檻 ${threshold}` : `，未超過敏感族群門檻 ${threshold}`}
                    </span>
                  </>
                ) : (
                  <span>PM2.5 {formatNumber(focusStation.pm25, 1)} μg/m³ · 風速 {formatNumber(focusStation.wind_speed, 1)} m/s</span>
                )}
              </div>
            </div>
          )}
          {focusStation && (
            <div className="hero-actions">
              <a className="btn btn-primary" href={routeToHash({ name: "station", station: focusStation.station })}>
                {status.state === "expired" ? `查看${shortName(focusStation.station)}快照` : `查看${shortName(focusStation.station)}預報`}
              </a>
              <a className="btn" href={routeToHash({ name: "planner" })}>
                <Icon name="route" size={16} />
                比較兩地時段
              </a>
            </div>
          )}
          <p className="outlook-remaining" data-testid="outlook-remaining" data-state={status.state}>
            <strong>{status.state === "expired" ? "預報已過期" : status.state === "short" ? "預報時數不足" : "預報可用"}</strong>{" "}
            {status.state !== "expired" && <span>目前還剩 {status.hours} 小時（各地點取最長）</span>}
            {status.stale && <span>模型資料較舊，已暫停提供時段建議</span>}
          </p>
        </div>
        {focusStation && worstOutlook?.peak && (
          <div
            className="hero-chart"
            role="img"
            aria-label={`${focusStation.station} 過去 ${focusHistory.length} 小時與預報，峰值 ${formatNumber(worstOutlook.peak.p50)}（${formatHour(worstOutlook.peak.t)}）；陰影為 P10–P90 區間。逐時數值見下方逐時預報板。`}
          >
            <ForecastBand
              height={300}
              history={focusHistory.map((h) => ({ label: formatHour(h.t), value: h.aqi }))}
              forecast={focusForecast.map((f) => ({ label: formatHour(f.t), p10: f.p10, p50: f.p50, p90: f.p90 }))}
              threshold={threshold}
              peak={focusForecast.findIndex((f) => f.t === worstOutlook.peak?.t)}
            />
          </div>
        )}
      </header>

      {isModel && <StaleNotice latest={overview.latest} nowMs={nowMs} />}

      {favorites.length > 0 && (
        <section className="card home-favorites" aria-labelledby="favorite-stations-title">
          <h2 id="favorite-stations-title">常用地點</h2>
          <ul>
            {favorites.map(({ station, peak }) => (
              <li key={station.station}>
                <a className="btn" href={routeToHash({ name: "station", station: station.station })}>
                  {station.station}
                </a>
                <span className="muted small">{peak ? "預報峰值" : "快照 AQI"}{" "}</span>
                <AqiChip value={peak?.p50 ?? station.aqi} categories={overview.categories} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <PlaceRows outlooks={outlooks} categories={overview.categories} isModel={isModel} next={next} />

      <OutlookBoard
        outlooks={outlooks} worst={worstOutlook} categories={overview.categories} threshold={threshold} isModel={isModel}
        source={
          <>
            {isModel
              ? "Open-Meteo · CAMS Global 模型估算。非測站實測或健康警示。"
              : provenance.is_simulated
                ? "固定種子測試資料。"
                : `資料：${provenance.data_source}。`}{" "}
            <a href={routeToHash({ name: "data" })}>方法與資料可信度</a>
          </>
        }
      />

      <section className="next" aria-labelledby="next-title">
        <h2 id="next-title">接著可以看</h2>
        <div className="insights">
        {worst && (
          <a
            className="insight"
            href={routeToHash({ name: "station", station: worst.station })}
            data-category={categoryOf(worst.aqi, overview.categories)?.key ?? "none"}
          >
            <span className="stat-label"><Icon name="peak" size={15} />目前最高</span>
            <strong className="insight-title">{worst.station}</strong>
            <AqiChip value={worst.aqi} categories={overview.categories} />
            <span className="insight-more small">查看 24 小時機率預報與出門時段 →</span>
          </a>
        )}
        {worst && upstream && (
          <a className="insight" href={routeToHash({ name: "propagation" })} data-testid="upstream-insight">
            <span className="stat-label"><Icon name="signal" size={15} />上游訊號</span>
            <strong className="insight-title">
              {shortName(worst.station)} 通常落後 {shortName(upstream.upstream)} 約 {upstream.lag_hours} 小時
            </strong>
            <span>
              {shortName(upstream.upstream)} 現在 <AqiChip value={upstreamStation?.aqi ?? null} categories={overview.categories} />
            </span>
            <span className="insight-more small">由去季節化互相關找出的領先關係 →</span>
          </a>
        )}
        {rising ? (
          <a
            className="insight"
            href={routeToHash({ name: "station", station: rising.station.station })}
            data-category={categoryOf(rising.median, overview.categories)?.key ?? "none"}
          >
            <span className="stat-label"><Icon name="trend" size={15} />未來 6 小時預估上升最多</span>
            <strong className="insight-title">
              {rising.station.station}（{formatSigned(rising.rise, 0)}）
            </strong>
            <span>
              預估中位數最高 <AqiChip value={rising.median} categories={overview.categories} />
            </span>
            <span className="insight-more small">最壞情境（P90，十次約一次會更糟）{formatNumber(rising.worst)} →</span>
          </a>
        ) : (
          <div className="insight" data-testid="rising-insufficient">
            <span className="stat-label"><Icon name="trend" size={15} />未來 6 小時預估上升最多</span>
            <strong className="insight-title">{hasSixHours ? "缺少目前 AQI" : "未來預報不足 6 小時"}</strong>
            <span className="insight-more small">需有同一地點的目前 AQI 和未來 6 小時預報，才能比較升幅。</span>
          </div>
        )}
        </div>
      </section>

      <section className="card home-map" aria-labelledby="map-title">
        <div className="home-map-find">
          <h2 id="map-title">{isModel ? "模型格點在哪裡" : "測站在哪裡"}</h2>
          <div className="row">
            <label className="field">篩選地圖與表格
              <input className="input" type="search" placeholder="地點、縣市或空氣分級" maxLength={60}
                value={mapQuery} onChange={event => setMapQuery(event.target.value)} />
            </label>
            {mapQuery && <button className="btn" type="button" onClick={() => setMapQuery("")}>清除地圖篩選</button>}
          </div>
          <p className="small muted" role="status">{mapRows.length ? `顯示 ${mapRows.length} / ${stations.length} 個地點` : "沒有符合的地點，請換個關鍵字。"}</p>
        </div>
          {mapRows.length > 0 && <ChartFrame
            interactive
            title={isModel ? "區域模型格點分布與目前 AQI" : "測站分布與目前 AQI"}
            summary={mapRows.map((s) => `${s.station} ${formatNumber(s.aqi)}（${s.category_label}）`).join("、")}
            table={
              <table>
                <thead>
                  <tr>
                    <th scope="col">{isModel ? "模型格點" : "測站"}</th>
                    <th scope="col">縣市</th>
                    <th scope="col">AQI</th>
                    <th scope="col">分級</th>
                    <th scope="col">經緯度</th>
                  </tr>
                </thead>
                <tbody>
                  {mapRows.map((s) => (
                    <tr key={s.station}>
                      <th scope="row">{s.station}</th>
                      <td>{s.county}</td>
                      <td className="num">{formatNumber(s.aqi)}</td>
                      <td>{s.category_label}</td>
                      <td>
                        {formatCoordinate(s.latitude)}, {formatCoordinate(s.longitude)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            }
          >
            <TaiwanMap
              stations={mapStations.map((s) => ({
                name: s.station,
                lon: s.longitude,
                lat: s.latitude,
                category: categoryOf(s.aqi, overview.categories)?.key ?? null,
                label: `${shortName(s.station)} ${formatNumber(s.aqi)}`,
                emphasis: s.aqi !== null && s.station === mapRows[0]?.station,
              }))}
              hrefFor={(station) => routeToHash({ name: "station", station })}
            />
          </ChartFrame>}
      </section>
    </div>
  );
}

export default function Home() {
  useDocumentTitle("");
  const overview = useDataset("overview.json");
  const propagation = useDataset("propagation.json");
  const provenance = useDataset("provenance.json");
  return (
    <div className="page">
      <Gate<[Overview, Propagation, Provenance]> states={[overview, propagation, provenance]}>{(o, p, d) => <Dashboard overview={o} propagation={p} provenance={d} />}</Gate>
    </div>
  );
}
