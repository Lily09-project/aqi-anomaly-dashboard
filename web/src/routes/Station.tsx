import { Dial } from "../components/Dial";
import { useEffect, useState } from "react";
import { useDataset, useDocumentTitle, useNow, useRoute } from "../app/hooks";
import { AqiChip } from "../components/Aqi";
import { ScrollRegion } from "../components/ScrollRegion";
import { Chapter } from "../components/Chapter";
import { ChartFrame, ForecastBand, Legend, type LegendItem } from "../components/charts";
import { DataTime, StaleNotice } from "../components/Freshness";
import { Icon } from "../components/Icon";
import { PAGE_ICON } from "../components/pageIcons";
import { EmptyState, Gate } from "../components/States";
import { ADVICE, bestWindow, categoryOf, exceedanceProbability, futureForecast, windowRisks } from "../lib/air";
import { downloadText, toCsv } from "../lib/csv";
import { addHours, formatHour, formatNumber, formatPercent, formatSpan } from "../lib/format";
import { claimFocusRequest, requestFocusAfterRoute } from "../lib/focus";
import { setFavoriteStation, useFavoriteStations } from "../lib/favoriteStations";
import { routeToHash, type Sensitivity } from "../lib/router";
import type { Model, Overview, Provenance } from "../lib/types";
import "./Station.css";

const HISTORY_SHOWN = 48;
const DURATIONS = [1, 2, 3, 4, 6, 8, 12];
const AUDIENCE: Record<Sensitivity, string> = { sensitive: "敏感族群", general: "一般民眾" };
/** At or above this average exceedance risk, even the best window is "least bad", not "recommended". */
const HIGH_RISK = 0.5;

interface Props {
  station: string;
  sensitivity: Sensitivity;
  hours: number;
}

function StationView({ overview, model, provenance, station: name, sensitivity, hours }: Props & { overview: Overview; model: Model; provenance: Provenance }) {
  const [, navigate] = useRoute();
  const nowMs = useNow();
  const favoriteNames = useFavoriteStations();
  const [favoriteError, setFavoriteError] = useState(false);
  const favorite = favoriteNames.includes(name);
  const station = overview.stations.find((s) => s.station === name);
  const locationLabel = provenance.is_model_estimate ? "模型格點" : "測站";
  // The page remounts per station, so a station switch lands here: give focus back to the switcher the user used.
  useEffect(() => {
    if (claimFocusRequest("station-switch")) document.getElementById("station-switch")?.focus({ preventScroll: true });
  }, []);
  if (!station) {
    return (
      <EmptyState title={"找不到這個" + locationLabel} asPageTitle>
        <p>
          「{name}」不在資料中。<a href={routeToHash({ name: "home" })}>回到總覽</a>選擇{locationLabel}。
        </p>
      </EmptyState>
    );
  }

  const threshold = overview.planner_thresholds[sensitivity];
  const forecast = station.forecast;
  const availableForecast = futureForecast(forecast, nowMs);
  const best = bestWindow(availableForecast, hours, threshold);
  const risks = windowRisks(availableForecast, hours, threshold);
  const validRisks = risks.filter((risk) => risk !== null);
  const worstRisk = validRisks.length ? Math.max(...validRisks) : null;
  const worstStart = worstRisk === null ? -1 : risks.indexOf(worstRisk);
  const category = categoryOf(station.aqi, overview.categories);
  const advice = category ? ADVICE[category.key] : undefined;
  const coverage = model.horizons.map((h) => h.coverage);
  const update = (patch: Partial<Props>) =>
    navigate({ name: "station", station: name, sensitivity, hours, ...patch }, { replace: true });

  const windowStart = best ? availableForecast[best.start] : undefined;
  const windowEnd = best ? availableForecast[best.start + hours - 1] : undefined;
  const chartWindowStart = windowStart ? forecast.findIndex((item) => item.h === windowStart.h) : -1;
  const forecastLegend: LegendItem[] = [
    { key: "history", label: provenance.is_model_estimate ? "過去模型估算" : "過去資料", mark: "history" },
    { key: "median", label: "點預測（P50）", mark: "median" },
    { key: "band", label: "80% 預測區間（P10–P90）", mark: "band" },
    { key: "threshold", label: `${AUDIENCE[sensitivity]}門檻 ${threshold}`, mark: "threshold" },
    ...(best && chartWindowStart >= 0 ? [{ key: "window", label: best.risk >= HIGH_RISK ? "相對最低時段" : "建議時段", mark: "window" as const }] : []),
  ];

  const answer =
    best && windowStart && windowEnd ? (
      <>
        {best.risk >= HIGH_RISK ? "相對最低" : "建議"}{" "}
        <strong className="station-best-window" data-testid="best-window" data-window-start={windowStart.t}>
          {formatSpan(windowStart.t, addHours(windowEnd.t, 1))}
        </strong>
        ，平均超標機率 <strong data-testid="best-risk">{formatPercent(best.risk, 1)}</strong>。
      </>
    ) : (
      <>目前剩餘的未來預報不足以安排 {hours} 小時活動。</>
    );

  return (
    <div className="stack">
      <header className="station-head">
        <div className="station-title">
          <span className="eyebrow">
            <Icon name={PAGE_ICON.station} size={14} />
            {station.county}
          </span>
          <h1>{station.station}</h1>
          {/* The visible text names the action and is the accessible name, so voice control and screen readers agree. */}
          <button className="btn" type="button" data-testid="favorite-toggle" onClick={() => setFavoriteError(!setFavoriteStation(name, !favorite))}>
            {favorite ? "移出常用地點" : "加入常用地點"}
          </button>
          {favoriteError && <p className="muted small" role="status">這個瀏覽器目前無法儲存常用地點。</p>}
        </div>
        <div className="station-actions">
          <label className="field station-switch">
            <span className="label">切換{locationLabel}</span>
            <select
              id="station-switch"
              className="input"
              value={station.station}
              onChange={(e) => {
                requestFocusAfterRoute("station-switch");
                navigate({ name: "station", station: e.target.value, sensitivity, hours });
              }}
            >
              {overview.stations.map((s) => (
                <option key={s.station} value={s.station}>
                  {s.station}
                </option>
              ))}
            </select>
          </label>
          <a className="btn" href={routeToHash({ name: "planner", a: station.station, hours, threshold })}>比較另一個地點</a>
        </div>
      </header>
      {favoriteNames.some(item => item !== name && overview.stations.some(s => s.station === item)) && (
        <details className="card" data-testid="paired-favorites">
          <summary>與常用地點規劃共同時段</summary>
          <p className="small muted">保留目前的連續時數與 AQI 門檻，選擇另一地點。</p>
          <div className="row">
            {favoriteNames.filter(item => item !== name && overview.stations.some(s => s.station === item)).map(item => (
              <a className="btn" key={item} href={routeToHash({ name: "planner", a: name, b: item, hours, threshold })}>
                {name} × {item}
              </a>
            ))}
          </div>
        </details>
      )}

      {provenance.is_model_estimate && <StaleNotice latest={overview.latest} nowMs={nowMs} />}

      <section className="now-panel" aria-label="目前狀態">
        <div className="now-main" data-category={category?.key ?? "none"}>
          <svg className="station-horizon" viewBox="0 0 440 135" preserveAspectRatio="none" aria-hidden="true">
            <path d="M0 13 45 30 72 58 96 55 165 92 223 118 284 78 311 82 350 49 373 51 440 4V135H0Z" opacity=".12" />
            <path d="M0 47 42 56 82 86 106 82 173 118 263 127 327 98 377 79 394 59 440 44V135H0Z" opacity=".17" />
            <path d="M0 79Q55 83 112 115T310 118L385 94 440 68V135H0Z" opacity=".27" />
          </svg>
          <span className="now-main-label">{provenance.is_model_estimate ? "目前美國 AQI" : "目前 AQI"}</span>
          <div className="station-dial">
            <Dial value={station.aqi} peak={null} category={category?.key ?? "none"} />
            <span className="aqi-big" data-testid="current-aqi">
              {formatNumber(station.aqi)}
            </span>
          </div>
          <span className="now-main-cat">{category?.label ?? "無資料"}</span>
        </div>
        <div className="now-advice">
          <span className="muted small"><DataTime latest={overview.latest} nowMs={nowMs} /></span>
          <span className="stat-label">{AUDIENCE[sensitivity]}活動建議</span>
          <p data-testid="advice">{advice ? advice[sensitivity] : "無資料"}</p>
          <span className="muted small">{provenance.is_model_estimate ? "參考美國 AQI 分級 · 模型估算" : "依環境部 AQI 分級的活動建議改寫"}</span>
        </div>
      </section>

      <Chapter
        no="01"
        title="最佳出門時段"
        className="planner station-forecast"
        takeaway={answer}
        liveTakeaway
        howTo={
          <>
            <p>
              實線為歷史資料，虛線為點預測，陰影為 80% 目標覆蓋率區間。
            </p>
            <p>
              各時距實測覆蓋率 {formatPercent(Math.min(...coverage), 0)}–{formatPercent(Math.max(...coverage), 0)}。{" "}
              <a href={routeToHash({ name: "model" })}>模型與區間說明</a>
            </p>
          </>
        }
      >
        {availableForecast.length > 0 && (
          <ScrollRegion label="逐時 AQI 點預測，可左右捲動">
            <ol className="station-hourly" role="list">
              {availableForecast.map((hour, index) => {
                const inWindow = best !== null && index >= best.start && index < best.start + hours;
                return (
                  <li key={hour.h} data-best={inWindow}>
                    <time dateTime={hour.t}>{formatHour(hour.t)}</time>
                    <AqiChip value={hour.p50} categories={overview.categories} />
                    {inWindow && <small className="station-hour-note">{best.risk >= HIGH_RISK ? "相對最低" : "建議"}</small>}
                  </li>
                );
              })}
            </ol>
          </ScrollRegion>
        )}
        <div className="planner-controls">
          <fieldset className="segmented">
            <legend>誰要出門</legend>
            <div className="segmented-track">
              {(Object.keys(AUDIENCE) as Sensitivity[]).map((key) => (
                <label key={key}>
                  <input type="radio" name="sensitivity" value={key} checked={sensitivity === key} onChange={() => update({ sensitivity: key })} />
                  <span>{AUDIENCE[key]}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <label className="field">
            <span className="label">活動時長</span>
            <select className="input" value={hours} onChange={(e) => update({ hours: Number(e.target.value) })}>
              {/* The URL accepts any whole hour from 1 to 12; list the current one even when it is not a preset. */}
              {(DURATIONS.includes(hours) ? DURATIONS : [...DURATIONS, hours].sort((x, y) => x - y)).map((d) => (
                <option key={d} value={d}>
                  {d} 小時
                </option>
              ))}
            </select>
          </label>
          <p className="muted small planner-threshold">
            超標門檻：AQI &gt; {threshold}（{AUDIENCE[sensitivity]}）
          </p>
        </div>

        <div className="planner-result" aria-live="polite" data-testid="planner-result">
          {best && windowStart && windowEnd ? (
            <>
              {best.risk >= HIGH_RISK && (
                <p className="notice planner-warning" data-testid="planner-warning">
                  所有候選時段{best.risk >= 0.995 ? "都預估會超標" : `的平均超標機率至少 ${formatPercent(best.risk, 0)}`}。{AUDIENCE[sensitivity]}可改到室內或縮短時間。
                </p>
              )}
              <p className="muted">
                比較 {validRisks.length} 個連續 {hours} 小時時段。選中時段的預估中位數 AQI 約 {formatNumber(best.meanP50)}。
                {worstRisk !== null && worstRisk - best.risk > 0.005 && availableForecast[worstStart] && (
                  <> 風險最高：{formatHour(availableForecast[worstStart].t)} 起（{formatPercent(worstRisk, 1)}）。</>
                )}
              </p>
            </>
          ) : (
            <p>目前剩餘的未來預報不足以安排 {hours} 小時活動。</p>
          )}
        </div>

        <ChartFrame
          title={`${station.station} AQI：過去 ${HISTORY_SHOWN} 小時與資料時間起算的 24 小時預報`}
          legend={<Legend series={forecastLegend} />}
          summary={(provenance.is_model_estimate ? "實線為每 3 小時模型估算值與時點間插值" : "實線為來源資料") + "、虛線為點預測，陰影為目標覆蓋率 80% 的預測區間；紅線是" + AUDIENCE[sensitivity] + "門檻 " + threshold + (windowStart ? `，綠色區塊是${best && best.risk >= HIGH_RISK ? "相對最低" : "建議"}時段` : "") + "；最佳時段只比較尚未發生的預報。"}
          table={
            <table data-testid="forecast-table" data-as-of-ms={nowMs}>
              <thead>
                <tr>
                  <th scope="col">時間</th>
                  <th scope="col">P10</th>
                  <th scope="col">P50</th>
                  <th scope="col">P90</th>
                  <th scope="col">超標機率</th>
                </tr>
              </thead>
              <tbody>
                {availableForecast.length ? (
                  availableForecast.map((f) => (
                    <tr key={f.h} data-forecast-time={f.t}>
                      <th scope="row">{formatHour(f.t)}</th>
                      <td className="num">{formatNumber(f.p10)}</td>
                      <td className="num">{formatNumber(f.p50)}</td>
                      <td className="num">{formatNumber(f.p90)}</td>
                      <td className="num">{formatPercent(exceedanceProbability(f, threshold), 1)}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5}>目前沒有尚未發生的預報時段。</td>
                  </tr>
                )}
              </tbody>
            </table>
          }
        >
          {forecast.length ? (
            <ForecastBand
              history={station.history.slice(-HISTORY_SHOWN).map((h) => ({ label: formatHour(h.t), value: h.aqi }))}
              forecast={forecast.map((f) => ({ label: formatHour(f.t), p10: f.p10, p50: f.p50, p90: f.p90 }))}
              threshold={threshold}
              window={best && chartWindowStart >= 0 ? { start: chartWindowStart, hours } : null}
            />
          ) : (
            <p className="muted">目前沒有可繪製的模型預報資料。</p>
          )}
        </ChartFrame>
        <div className="row">
          <button type="button" className="btn" disabled={!availableForecast.length} onClick={() => {
            const rows = availableForecast.map(hour => ({
              location: station.station, origin: overview.latest, time: hour.t, horizon_hours: hour.h,
              p10: hour.p10, p50: hour.p50, p90: hour.p90,
              threshold, exceedance_probability: exceedanceProbability(hour, threshold),
              source: provenance.provider,
            }));
            downloadText("aqi-forecast.csv", toCsv([
              "location", "origin", "time", "horizon_hours", "p10", "p50", "p90",
              "threshold", "exceedance_probability", "source",
            ], rows), "text/csv;charset=utf-8");
          }}>下載未來預報 CSV</button>
        </div>
      </Chapter>
      <section className="card station-environment" aria-labelledby="station-environment-title">
        <h2 id="station-environment-title">污染物與氣象</h2>
        {station.last_observed !== undefined && (
          <p className="muted small">本次資料最近一筆有效 AQI 為 {station.last_observed?.replace("T", " ") ?? "無資料"}。
            {station.forecast_input_filled && "此時段缺測，預測輸入沿用三小時內的有效值。"}</p>
        )}
        <dl>
          <div><dt>PM2.5</dt><dd>{formatNumber(station.pm25, 1)} µg/m³</dd></div>
          <div><dt>PM10</dt><dd>{formatNumber(station.pm10, 1)} µg/m³</dd></div>
          <div><dt>臭氧</dt><dd>{formatNumber(station.o3, 1)} {provenance.ozone_unit ?? "ppb"}</dd></div>
          <div><dt>風速</dt><dd>{formatNumber(station.wind_speed, 1)} m/s</dd></div>
        </dl>
      </section>
    </div>
  );
}

export default function Station(props: Props) {
  const overview = useDataset("overview.json");
  const model = useDataset("model.json");
  const provenance = useDataset("provenance.json");
  // An unknown name must not become the tab title; the page then says the location was not found.
  const missing = overview.status === "ready" && !overview.data.stations.some((s) => s.station === props.station);
  useDocumentTitle(missing ? "找不到這個地點" : props.station);
  return (
    <div className="page">
      <Gate<[Overview, Model, Provenance]> states={[overview, model, provenance]}>{(o, m, p) => <StationView overview={o} model={m} provenance={p} {...props} />}</Gate>
    </div>
  );
}
