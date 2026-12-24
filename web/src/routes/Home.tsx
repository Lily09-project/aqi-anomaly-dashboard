import { Dial } from "../components/Dial";
import { Fragment, useState, type CSSProperties } from "react";
import { useDataset, useDocumentTitle, useNow } from "../app/hooks";
import { AqiChip, ScaleLegend } from "../components/Aqi";
import { ChartFrame, TaiwanMap } from "../components/charts";
import { DataTime, StaleNotice } from "../components/Freshness";
import { Icon } from "../components/Icon";
import { PAGE_ICON } from "../components/pageIcons";
import { ScrollRegion } from "../components/ScrollRegion";
import { Gate } from "../components/States";
import { categoryOf, futureForecast } from "../lib/air";
import { forecastStatus } from "../lib/forecastStatus";
import { useFavoriteStations } from "../lib/favoriteStations";
import { formatClock, formatHour, formatNumber, formatSigned } from "../lib/format";
import { routeToHash } from "../lib/router";
import type { Category, Overview, Propagation, Provenance, QuantileHour, Station } from "../lib/types";
import "./Home.css";

const shortName = (name: string) => name.replace(/(?:測站|網格)$/, "");

const NEXT_HOURS = 6;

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

/** One card per location: now, the next 24 hours as a colour strip, and the figures behind it. */
function PlaceCards({ outlooks, categories, isModel, next }: { outlooks: Outlook[]; categories: Category[]; isModel: boolean; next: Map<string, QuantileHour[] | null> }) {
  return (
    <section className="places" aria-labelledby="places-title">
      <div className="places-head">
        <h2 id="places-title">{outlooks.length === 4 ? "四個地點" : `${outlooks.length} 個地點`}</h2>
        <p className="muted small">{outlooks.some(o => o.future.length) ? "儀表 0–150：彩色弧是現在的 AQI，黑點是預報峰值；色條每格 1 小時（P50 分級）" : "目前顯示最近一次資料快照"}</p>
      </div>
      <ul className="station-list">
        {outlooks.map((o) => {
          const now = categoryOf(o.station.aqi, categories);
          return (
            <li key={o.station.station}>
              <a className="station-card" href={routeToHash({ name: "station", station: o.station.station })}>
                <span className="place-top">
                  <span className="station-name">
                    <strong>{o.station.station}</strong>
                    <span className="station-sub small">{o.station.county}{isModel ? " · 模型格點" : ""}</span>
                  </span>
                  <span className="place-band" data-category={now?.key ?? "none"}>{now?.label ?? o.station.category_label}</span>
                </span>
                <span className="place-now">
                  <Dial value={o.station.aqi} peak={o.peak ? o.peak.p50 : null} category={now?.key ?? "none"} />
                  <span className="place-now-value num">{formatNumber(o.station.aqi)}</span>
                  <span className="muted small">{o.future.length ? "現在 AQI" : "快照 AQI"}</span>
                </span>
                <span className="strip" aria-hidden="true">
                  {o.future.map((f, i) => (
                    <span key={f.t} className={i === o.peakIndex ? "cell is-peak" : "cell"} data-category={categoryOf(f.p50, categories)?.key ?? "none"} />
                  ))}
                </span>
                <span className="place-facts small">
                  <span><span className="muted">預報峰值</span><strong className="num">{o.peak ? formatNumber(o.peak.p50) : "—"}</strong></span>
                  <span><span className="muted">PM2.5</span><strong className="num">{formatNumber(o.station.pm25, 1)}</strong></span>
                  <span><span className="muted">風速 m/s</span><strong className="num">{formatNumber(o.station.wind_speed, 1)}</strong></span>
                </span>
                {!o.peak ? <span className="muted small">沒有未來預報</span> : !next.get(o.station.station) && <span className="muted small">未來預報不足 6 小時</span>}
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** "Now → next 24 hours" for every location: a heat map of hourly medians, peaks outlined. */
function OutlookBoard({ outlooks, worst, categories, threshold, isModel }: { outlooks: Outlook[]; worst?: Outlook; categories: Category[]; threshold: number; isModel: boolean }) {
  const longest = outlooks.reduce<Outlook | undefined>((top, o) => (!top || o.future.length > top.future.length ? o : top), undefined);
  const columns = longest?.future.length ?? 0;
  const exceeding = outlooks.filter((o) => o.above > 0);
  const worstCategory = worst?.peak ? categoryOf(worst.peak.p50, categories) : null;

  return (
    <section className="outlook card" aria-labelledby="outlook-title">
      <header className="outlook-head">
        <h2 id="outlook-title">
          逐時預報板：現在 <span aria-hidden="true">→</span>
          <span className="visually-hidden">到</span> 未來 24 小時
        </h2>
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
      </header>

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
    </section>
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
  const focusValue = worstOutlook?.peak?.p50 ?? focusStation?.aqi ?? null;
  const focusUpper = worstOutlook ? upperOf(worstOutlook.future) : null;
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
        <div className="hero-heading">
          <p className="hero-meta small">
            <DataTime latest={overview.latest} nowMs={nowMs} /> · {isModel ? "CAMS 模型估算" : provenance.is_simulated ? "測試資料" : "公開資料快照"}
          </p>
          <h1><span className="hero-line">接下來 24 小時，</span><span className="hero-line">哪裡的空氣要留意？</span></h1>
          <p className="outlook-remaining" data-testid="outlook-remaining" data-state={status.state}>
            <strong>{status.state === "expired" ? "預報已過期" : status.state === "short" ? "預報時數不足" : "預報可用"}</strong>{" "}
            {status.state !== "expired" && <span>目前還剩 {status.hours} 小時（各地點取最長）</span>}
            {status.stale && <span>模型資料較舊，已暫停提供時段建議</span>}
          </p>
        </div>
        {focusStation && (
          <article className="hero-focus" aria-labelledby="hero-focus-title" data-category={categoryOf(focusValue, overview.categories)?.key ?? "none"}>
            <p className="hero-focus-label">{worstOutlook ? "預報 AQI 最高" : "快照中 AQI 最高"}</p>
            <div className="hero-focus-main">
              <div>
                <h2 id="hero-focus-title">{focusStation.station}</h2>
                {worstOutlook?.peak && <p className="hero-focus-sub">峰值在 {formatHour(worstOutlook.peak.t)}</p>}
              </div>
              <div className="hero-focus-figure">
                <span className="hero-focus-value num">{formatNumber(focusValue)}</span>
                <span className="place-band" data-category={categoryOf(focusValue, overview.categories)?.key ?? "none"}>
                  {categoryOf(focusValue, overview.categories)?.label ?? "無資料"}
                </span>
              </div>
            </div>
            {worstOutlook && focusUpper !== null && (
              <p className="hero-focus-sub">
                現在 {formatNumber(focusStation.aqi)} · 區間上界最高 {formatNumber(focusUpper)}
                {focusUpper > threshold ? `，可能超過敏感族群門檻 ${threshold}` : `，未超過敏感族群門檻 ${threshold}`}
              </p>
            )}
            {worstOutlook ? (
              <div>
                <p className="hero-focus-sub">接下來的逐時 AQI 預報（P50）</p>
                <ol className="hero-hours" aria-label="逐時預報">
                  {worstOutlook.future.slice(0, NEXT_HOURS).map(hour => (
                    <li key={hour.t} data-category={categoryOf(hour.p50, overview.categories)?.key ?? "none"}>
                      <time dateTime={hour.t}>{formatClock(hour.t)}</time>
                      <strong>{formatNumber(hour.p50)}</strong>
                    </li>
                  ))}
                </ol>
              </div>
            ) : (
              <p className="snapshot-readings small">
                <span>PM2.5 <strong>{formatNumber(focusStation.pm25, 1)}</strong> μg/m³</span>
                <span>風速 <strong>{formatNumber(focusStation.wind_speed, 1)}</strong> m/s</span>
              </p>
            )}
            <div className="hero-actions">
              <a className="btn btn-primary" href={routeToHash({ name: "station", station: focusStation.station })}>
                {status.state === "expired" ? `查看${shortName(focusStation.station)}快照` : `查看${shortName(focusStation.station)}預報`}
              </a>
              <a className="btn" href={routeToHash({ name: "planner" })}>
                <Icon name="route" size={16} />
                比較兩地時段
              </a>
            </div>
          </article>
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

      <PlaceCards outlooks={outlooks} categories={overview.categories} isModel={isModel} next={next} />

      <div className="outlook-section">
        <OutlookBoard outlooks={outlooks} worst={worstOutlook} categories={overview.categories} threshold={threshold} isModel={isModel} />
        <p className="outlook-source small">
          {isModel
            ? "Open-Meteo · CAMS Global 模型估算。非測站實測或健康警示。"
            : provenance.is_simulated
              ? "固定種子測試資料。"
              : `資料：${provenance.data_source}。`}{" "}
          <a href={routeToHash({ name: "data" })}>方法與資料可信度</a>
        </p>
      </div>

      <section className="insights" aria-label="重點">
        {worst && (
          <a
            className="card insight"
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
          <a className="card insight" href={routeToHash({ name: "propagation" })} data-testid="upstream-insight">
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
            className="card insight"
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
          <div className="card insight" data-testid="rising-insufficient">
            <span className="stat-label"><Icon name="trend" size={15} />未來 6 小時預估上升最多</span>
            <strong className="insight-title">{hasSixHours ? "缺少目前 AQI" : "未來預報不足 6 小時"}</strong>
            <span className="insight-more small">需有同一地點的目前 AQI 和未來 6 小時預報，才能比較升幅。</span>
          </div>
        )}
      </section>

      <div className="home-lower">
        <section className="card home-map" aria-labelledby="map-title">
          <h2 id="map-title" className="section-title">
            {isModel ? "模型格點在哪裡" : "測站在哪裡"}
          </h2>
          <div className="row">
            <label className="field">篩選地圖與表格
              <input className="input" type="search" placeholder="地點、縣市或空氣分級" maxLength={60}
                value={mapQuery} onChange={event => setMapQuery(event.target.value)} />
            </label>
            {mapQuery && <button className="btn" type="button" onClick={() => setMapQuery("")}>清除地圖篩選</button>}
          </div>
          <p className="small muted" role="status">{mapRows.length ? `顯示 ${mapRows.length} / ${stations.length} 個地點` : "沒有符合的地點，請換個關鍵字。"}</p>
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

        <section aria-labelledby="tour-title" className="tour">
          <h2 id="tour-title" className="section-title">
            接著可以看
          </h2>
          <ol className="tour-list">
            <li>
              <a className="tour-card" href={routeToHash({ name: "planner" })}>
                <span className="tour-no" aria-hidden="true">
                  <Icon name={PAGE_ICON.planner} size={20} />
                </span>
                <strong>兩地規劃</strong>
                <span className="tour-q">出發地和目的地，哪個時段兩邊都好？</span>
              </a>
            </li>
            <li>
              <a className="tour-card" href={routeToHash({ name: "propagation" })}>
                <span className="tour-no" aria-hidden="true">
                  <Icon name={PAGE_ICON.propagation} size={20} />
                </span>
                <strong>時序關聯</strong>
                <span className="tour-q">哪個地點的 PM2.5 先變化？</span>
                <span className="muted small">
                  {propagation.links.length
                    ? `目前找到 ${propagation.links.length} 組達門檻的領先關係，可逐時回放。`
                    : "目前沒有達門檻的領先關係；仍可逐時回放各地點變化。"}
                </span>
              </a>
            </li>
            <li>
              <a className="tour-card" href={routeToHash({ name: "anomalies" })}>
                <span className="tour-no" aria-hidden="true">
                  <Icon name={PAGE_ICON.anomalies} size={20} />
                </span>
                <strong>異常事件</strong>
                <span className="tour-q">什麼時候異常偏高？和什麼一起偏離？</span>
              </a>
            </li>
            <li>
              <a className="tour-card" href={routeToHash({ name: "model" })}>
                <span className="tour-no" aria-hidden="true">
                  <Icon name={PAGE_ICON.model} size={20} />
                </span>
                <strong>模型監控</strong>
                <span className="tour-q">這些預報值得相信嗎？</span>
              </a>
            </li>
          </ol>
        </section>
      </div>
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
