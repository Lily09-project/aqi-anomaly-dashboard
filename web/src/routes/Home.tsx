import { useLayoutEffect } from "react";
import { useDataset, useDocumentTitle, useNow } from "../app/hooks";
import { part } from "../app/part";
import { AqiChip } from "../components/Aqi";
import { DataTime, StaleNotice } from "../components/Freshness";
import { Icon } from "../components/Icon";
import { ErrorState, Loading } from "../components/States";
import { categoryOf } from "../lib/air";
import { formatHour, formatNumber, whenPhrase } from "../lib/format";
import { readOverview, shortName, type OverviewReading } from "../lib/outlook";
import { routeToHash } from "../lib/router";
import type { Overview, Provenance, QuantileHour } from "../lib/types";
import "../components/charts.css";
import "./Home.css";

// The chart library and the sections below the fold load after the answer, not before it.
const { Part: ForecastBand, preload: loadCharts } = part(() => import("../components/charts").then((m) => m.ForecastBand));
const { Part: HomeSections, preload: loadSections } = part(() => import("./HomeSections").then((m) => m.default));

/** The page's question. index.html paints the same words before any script runs (App.test.tsx keeps them equal). */
export const HOME_TITLE = "台灣的空氣，哪裡最需要注意？";
export const HOME_WAITING = "空品資料載入中…";

/** Hours of history drawn before the forecast in the opening chart. */
const HERO_HISTORY = 24;

/** Highest P90 over the whole remaining forecast. */
const upperOf = (hours: QuantileHour[]) => (hours.length ? Math.max(...hours.map((f) => f.p90)) : null);

function Answer({ overview, provenance, nowMs, reading }: { overview: Overview; provenance: Provenance; nowMs: number; reading: OverviewReading }) {
  const { threshold, status, worstOutlook, worst } = reading;
  const isModel = provenance.is_model_estimate === true;
  const focusStation = worstOutlook?.station ?? worst;
  /** The forecast rises above the current value; otherwise now is the highest point and the headline says so. */
  const peakAhead = worstOutlook?.peak && !((worstOutlook.station.aqi ?? -Infinity) >= worstOutlook.peak.p50) ? worstOutlook.peak : null;
  const focusValue = peakAhead?.p50 ?? focusStation?.aqi ?? null;
  const focusUpper = worstOutlook ? upperOf(worstOutlook.future) : null;
  const focusCategory = categoryOf(focusValue, overview.categories);
  const focusForecast = focusStation?.forecast ?? [];
  const focusHistory = focusStation?.history.slice(-HERO_HISTORY) ?? [];
  return (
    <>
      <div className="hero-text">
        <h1>{HOME_TITLE}</h1>
        <h2 className="hero-answer" data-testid="hero-answer">
          {focusStation ? (
            <>
              <span className="hero-line">{shortName(focusStation.station)}的 AQI，</span>
              <span className="hero-line">{peakAhead ? `${whenPhrase(peakAhead.t, nowMs)}最高` : worstOutlook ? "現在最高" : "在這份快照中最高"}</span>
            </>
          ) : "目前沒有 AQI 資料"}
        </h2>
        <p className="hero-meta">
          <DataTime latest={overview.latest} nowMs={nowMs} /> · {isModel ? "CAMS 模型估算" : provenance.is_simulated ? "測試資料" : "公開資料快照"}
        </p>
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
            <a className="btn" href={routeToHash({ name: "days" })}>
              <Icon name="calendar" size={16} />
              哪天適合出門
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
    </>
  );
}

export default function Home() {
  useDocumentTitle("");
  const nowMs = useNow();
  useLayoutEffect(() => {
    // Ask for both now, even when the data is not in yet. A failure surfaces when they render.
    for (const load of [loadCharts, loadSections]) load().catch(() => undefined);
  }, []);
  const overview = useDataset("overview.json");
  const propagation = useDataset("propagation.json");
  const provenance = useDataset("provenance.json");
  const failed = [overview, propagation, provenance].find((state) => state.status === "error");
  const o = overview.status === "ready" ? overview.data : null;
  const p = provenance.status === "ready" ? provenance.data : null;
  const reading = o && p ? readOverview(o, nowMs, p.is_model_estimate === true) : null;
  const answered = o && p && reading && !failed;
  return (
    <div className="page">
      <div className="home" data-waiting={(!answered && !failed) || undefined}>
        <header className="hero">
          {answered ? <Answer overview={o} provenance={p} nowMs={nowMs} reading={reading} /> : (
            <div className="hero-text">
              <h1>{HOME_TITLE}</h1>
              {!failed && <p className="hero-meta">{HOME_WAITING}</p>}
            </div>
          )}
        </header>
        {failed?.status === "error" && <ErrorState error={failed.error} />}
        {/* Until the answer is in, the panel above already says so; a second visible box would only jump when it grows. */}
        {!answered && !failed && <div className="visually-hidden"><Loading label="空品資料載入中" /></div>}
        {answered && (
          <div className="home-rest">
            {propagation.status === "ready" ? (
              <>
                {p.is_model_estimate === true && <StaleNotice latest={o.latest} nowMs={nowMs} />}
                <HomeSections overview={o} propagation={propagation.data} provenance={p} nowMs={nowMs} reading={reading} fallback={<Loading />} />
              </>
            ) : <Loading />}
          </div>
        )}
      </div>
    </div>
  );
}
