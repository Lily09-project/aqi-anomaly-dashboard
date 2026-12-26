import { useState } from "react";
import { useDataset, useDocumentTitle } from "../app/hooks";
import { downloadText, toCsv } from "../lib/csv";
import { Chapter, PageHead } from "../components/Chapter";
import { PAGE_ICON } from "../components/pageIcons";
import { ChartFrame, Legend, MultiLine, type Series } from "../components/charts";
import { ScrollRegion } from "../components/ScrollRegion";
import { Gate } from "../components/States";
import { coverageStatus, skill, upstreamGain } from "../lib/analysis";
import { formatDay, formatNumber, formatPercent, formatSigned } from "../lib/format";
import { routeToHash } from "../lib/router";
import type { HorizonMetrics, Model } from "../lib/types";
import "./Model.css";

const COVERAGE_LABEL = { calibrated: "已校準", "too-narrow": "區間太窄", "too-wide": "區間偏寬" } as const;
const COVERAGE_TONE = { calibrated: "good", "too-narrow": "bad", "too-wide": "warn" } as const;
const DRIFT_LABEL: Record<string, string> = { stable: "穩定", watch: "留意", alert: "警示", insufficient: "資料不足" };
const DRIFT_TONE: Record<string, string> = { stable: "good", watch: "warn", alert: "bad", insufficient: "info" };
const FEATURE_LABEL: Record<string, string> = {
  aqi_now: "目前 AQI",
  aqi_lag1: "1 小時前 AQI",
  aqi_lag3: "3 小時前 AQI",
  aqi_mean6: "過去 6 小時平均",
  pm25_now: "目前 PM2.5",
  wind_now: "目前風速",
  clim_now: "此刻的典型 AQI",
  clim_target: "目標時刻的典型 AQI",
  upstream_anomaly: "上游地點的異常量",
};

/** One sentence answering "can I trust the forecast?" from which horizons beat persistence. */
function trustSentence(horizons: HorizonMetrics[]): string {
  const n = horizons.length;
  const losing = horizons.filter((h) => h.mae >= h.persistence_mae);
  if (n === 0) return "沒有可評估的預報時距。";
  if (losing.length === 0) return `${n} 個時距都贏過「維持現狀」，整段預報都可以參考。`;
  const leading = horizons.findIndex((h) => h.mae >= h.persistence_mae);
  const tailOnly = leading > 0 && leading + losing.length === n;
  if (tailOnly) return `${horizons[leading - 1]!.h} 小時內可以參考；最後 ${losing.length} 小時不如「維持現狀」。`;
  if (losing.length * 2 <= n) return `${n - losing.length}/${n} 個時距贏過「維持現狀」；第 ${losing.map((h) => h.h).join("、")} 小時不如它。`;
  return `多數時距沒有贏過「維持現狀」，這份預報較適合用來看 80% 區間的不確定性。`;
}

/** Skill against persistence per horizon: columns above the line beat it, below lose to it. */
function SkillColumns({ horizons }: { horizons: HorizonMetrics[] }) {
  const skills = horizons.map((h) => skill(h.mae, h.persistence_mae) * 100);
  const top = Math.max(1, ...skills);
  const bottom = Math.max(0, ...skills.map((v) => -v));
  const span = top + bottom;
  const zero = (top / span) * 100;
  const ticks = new Set([1, 6, 12, 18, 24, horizons.at(-1)?.h ?? 0]);
  return (
    <div className="skill-chart">
      <div className="skill-axis" aria-hidden="true">
        <span style={{ top: 0 }}>{formatSigned(top, 0)}%</span>
        <span style={{ top: `${zero}%` }}>0</span>
        {bottom > 0 && <span style={{ top: "100%" }}>−{bottom.toFixed(0)}%</span>}
      </div>
      <div className="skill-plot">
        <span className="skill-zero" style={{ top: `${zero}%` }} />
        {skills.map((v, i) => (
          <span key={horizons[i]!.h} className="skill-col">
            <span
              className="skill-bar"
              data-loses={v < 0 || undefined}
              style={v >= 0 ? { top: `${zero - (v / span) * 100}%`, height: `${Math.max((v / span) * 100, 0.6)}%` } : { top: `${zero}%`, height: `${(-v / span) * 100}%` }}
            />
          </span>
        ))}
      </div>
      <div className="skill-ticks" aria-hidden="true">
        {horizons.map((h) => (
          <span key={h.h}>{ticks.has(h.h) ? `${h.h}h` : ""}</span>
        ))}
      </div>
    </div>
  );
}

const HIGH_HORIZONS = [1, 6, 12, 24];
/** Fewer cases than this say little about how the forecast behaves in a pollution episode. */
const MIN_HIGH_CASES = 30;

/** Accuracy when it matters most: test hours whose actual AQI passed the sensitive-group threshold. */
function HighAqi({ horizons }: { horizons: HorizonMetrics[] }) {
  const rows = horizons.filter((h) => HIGH_HORIZONS.includes(h.h));
  const threshold = rows[0]?.high_aqi.threshold;
  if (threshold === undefined) return null;
  const most = Math.max(...rows.map((h) => h.high_aqi.count));
  return (
    <details className="more-chart" data-testid="high-aqi">
      <summary>空氣差的時候準不準（實際 AQI 超過 {threshold}）</summary>
      {most === 0 ? <p className="muted">測試期沒有超過 {threshold} 的小時，無法評估。</p> : (
        <>
          <ScrollRegion label="高 AQI 時段誤差">
            <table>
              <thead><tr><th scope="col">時距</th><th scope="col">筆數</th><th scope="col">本模型 MAE</th><th scope="col">維持現狀 MAE</th><th scope="col">全部時段 MAE</th></tr></thead>
              <tbody>{rows.map((h) => (
                <tr key={h.h}><th scope="row">{h.h} 小時</th><td className="num">{h.high_aqi.count}</td><td className="num">{formatNumber(h.high_aqi.mae, 2)}</td><td className="num">{formatNumber(h.high_aqi.persistence_mae, 2)}</td><td className="num">{h.mae.toFixed(2)}</td></tr>
              ))}</tbody>
            </table>
          </ScrollRegion>
          <p className="small muted">{most < MIN_HIGH_CASES ? `最多只有 ${most} 筆，樣本太少，僅供參考。` : "同一次污染的相鄰小時彼此相關，獨立樣本比筆數少。"}比較對象是 CAMS 模型估算值，不是測站實測。</p>
        </>
      )}
    </details>
  );
}

function ModelView({ model }: { model: Model }) {
  const horizons = model.horizons;
  const [diagnosticHours, setDiagnosticHours] = useState(horizons[0]?.h ?? 1);
  const diagnostics = horizons.flatMap(h => Object.entries(h.station_mae ?? {}).map(([station, mae]) => ({
    station, hours: h.h, mae, coverage: h.station_coverage?.[station] ?? null,
    test_size: h.station_test_size?.[station] ?? null, test_end: model.split.test_end,
  })));
  const labels = horizons.map((h) => `${h.h}h`);
  const beatsPersistence = horizons.filter((h) => h.mae < h.persistence_mae).length;
  const beatsClimatology = horizons.filter((h) => h.mae < h.climatology_mae);
  const losesClimatology = horizons.filter((h) => h.mae >= h.climatology_mae).map((h) => h.h);
  const meanCoverage = horizons.reduce((s, h) => s + h.coverage, 0) / Math.max(horizons.length, 1);
  const gains = horizons.map(upstreamGain);
  const shortGain = gains.slice(0, 6).filter((g): g is number => g !== null);
  const avgShortGain = shortGain.length ? shortGain.reduce((a, b) => a + b, 0) / shortGain.length : null;
  const maeSeries: Series[] = [
    { key: "mae", label: "本模型（含上游特徵）", values: horizons.map((h) => h.mae), tone: 1 },
    { key: "persistence", label: "持續性基準（未來和現在一樣）", values: horizons.map((h) => h.persistence_mae), tone: 2 },
    { key: "climatology", label: "氣候值基準（這個時段的典型值）", values: horizons.map((h) => h.climatology_mae), tone: 3 },
    { key: "without", label: "本模型（不含上游特徵）", values: horizons.map((h) => h.mae_without_upstream), tone: 4 },
  ];

  const coverages = horizons.map((h) => h.coverage);
  const minCoverage = coverages.length ? Math.min(...coverages) : null;
  const maxCoverage = coverages.length ? Math.max(...coverages) : null;
  const meanStatus = horizons.length ? coverageStatus(meanCoverage, model.target_coverage) : null;
  const longest = horizons.at(-1);
  const shiftWorse = horizons.filter((h) => h.mae_with_calibration_shift > h.mae).length;
  const shiftBetter = horizons.filter((h) => h.mae_with_calibration_shift < h.mae).length;
  const calibrationDays = (Date.parse(model.split.calibration_end) - Date.parse(model.split.train_end)) / 86_400_000;
  const drifting = model.drift.filter((d) => d.status === "alert" || d.status === "watch");
  const alerts = model.drift.filter((d) => d.status === "alert");

  return (
    <div className="stack">
      <PageHead
        icon={PAGE_ICON.model}
        kicker={`模型監控 · 測試期至 ${formatDay(model.split.test_end)}`}
        title="預報值得相信嗎？"
        answer={
          <>
            <p className="page-answer-label">答案</p>
            <p className="page-answer-text" data-testid="trust-answer">{trustSentence(horizons)}</p>
            <dl className="page-answer-figures">
              <div>
                <dt>個時距贏過「維持現狀」</dt>
                <dd>
                  {beatsPersistence}/{horizons.length}
                </dd>
              </div>
              <div>
                <dt>80% 區間實際涵蓋（目標 {formatPercent(model.target_coverage, 0)}）</dt>
                <dd>{formatPercent(meanCoverage, 1)}</dd>
              </div>
            </dl>
          </>
        }
      >
        <p>下面的數字都來自模型沒看過的日子，等於真的考過一次試。</p>
        <details className="head-method">
          <summary>怎麼算的</summary>
        <p>
          資料依時間切成訓練（至 {formatDay(model.split.train_end)}）、校準（至 {formatDay(model.split.calibration_end)}）與測試（至 {formatDay(model.split.test_end)}）三段，只用測試期計分。
        </p>
        </details>
        <p>
          <a href={routeToHash({ name: "accuracy" })}>看發布後的預報準不準 →</a>
        </p>
      </PageHead>

      <section className="kpis" aria-label="摘要">
        <div className="kpi">
          <span className="stat-label">優於持續性基準的時距</span>
          <span className="stat-value" data-testid="beats-persistence">
            {beatsPersistence}/{horizons.length}
          </span>
          <span className="muted small">
            1 小時預報的技術分數 {formatPercent(skill(horizons[0]?.mae ?? 0, horizons[0]?.persistence_mae ?? 0), 0)}
          </span>
        </div>
        <div className="kpi">
          <span className="stat-label">優於氣候值基準的時距</span>
          <span className="stat-value">
            {beatsClimatology.length}/{horizons.length}
          </span>
          <span className="muted small">
            {losesClimatology.length ? `第 ${losesClimatology.join("、")} 小時輸給典型值` : "所有時距都贏過典型值"}
          </span>
        </div>
        <div className="kpi">
          <span className="stat-label">80% 區間的平均實際覆蓋率</span>
          <span className="stat-value" data-testid="mean-coverage">
            {formatPercent(meanCoverage, 1)}
          </span>
          <span className="muted small">目標 {formatPercent(model.target_coverage, 0)}</span>
        </div>
        <div className="kpi">
          <span className="stat-label">上游特徵對下游地點的幫助</span>
          <span className="stat-value">{avgShortGain === null ? "—" : formatSigned(avgShortGain * 100, 1) + "%"}</span>
          <span className="muted small">1–6 小時的平均誤差降幅</span>
        </div>
      </section>

      <Chapter
        title="誤差：有沒有贏過簡單基準"
        takeaway={
          <>
            本模型在 <strong>{beatsPersistence}/{horizons.length}</strong> 個時距的誤差低於「維持現狀」，<strong>{beatsClimatology.length}/{horizons.length}</strong> 個時距低於「同時段典型值」。
          </>
        }
        foldNote
        howTo={
          <>
            <p>縱軸是平均絕對誤差（MAE，單位 AQI），越低越好；橫軸是往後預報幾小時。</p>
            <p>「維持現狀」假設未來和現在一樣；「典型值」用這個時段的歷史平均。贏不過它們的時距，預報就沒有額外價值。</p>
            <p>上方的技術分數是 1 小時預報相對「維持現狀」的誤差降幅；負值代表誤差反而較大。</p>
            {longest && (
              <p data-testid="shift-note">
                校準期的誤差中位數（{longest.h} 小時時距為 {formatSigned(longest.calibration_median_residual, 1)}）只列為診斷，沒有加到預報上：它只由約{" "}
                {formatNumber(calibrationDays, 0)} 天的校準資料估計，不一定延續到之後的時段。若加上去，測試期 {horizons.length} 個時距中有 {shiftWorse} 個誤差變大、{shiftBetter} 個變小。
              </p>
            )}
          </>
        }
      >
        {horizons[0] && beatsPersistence * 2 < horizons.length && (
          <p className="callout" data-testid="persistence-note">
            本模型在 {horizons.length - beatsPersistence}/{horizons.length} 個時距沒有贏過「維持現狀」。這份資料的 AQI 逐時變化很平滑（1 小時後與現在平均只差{" "}
            {formatNumber(horizons[0].persistence_mae, 2)}），維持現狀本身就是很強的基準；這裡的預報較適合用 80% 區間了解不確定性，而不是取代目前數值。
          </p>
        )}
        <div className="card">
          <ChartFrame
            title="每個時距比「維持現狀」少多少誤差（%）"
            summary={horizons.map((h) => `${h.h} 小時 ${formatSigned(skill(h.mae, h.persistence_mae) * 100, 0)}%`).join("、")}
            legend={
              <ul className="legend skill-legend">
                <li><span className="skill-swatch" />贏過維持現狀</li>
                <li><span className="skill-swatch" data-loses="true" />輸給維持現狀</li>
              </ul>
            }
            table={
              <table data-testid="mae-table">
                <thead>
                  <tr>
                    <th scope="col">時距</th>
                    {maeSeries.map((s) => (
                      <th scope="col" key={s.key}>
                        {s.label}
                      </th>
                    ))}
                    <th scope="col">相對維持現狀</th>
                    <th scope="col">RMSE</th>
                  </tr>
                </thead>
                <tbody>
                  {horizons.map((h) => (
                    <tr key={h.h}>
                      <th scope="row">{h.h} 小時</th>
                      <td className="num">{h.mae.toFixed(2)}</td>
                      <td className="num">{h.persistence_mae.toFixed(2)}</td>
                      <td className="num">{h.climatology_mae.toFixed(2)}</td>
                      <td className="num">{h.mae_without_upstream.toFixed(2)}</td>
                      <td className="num">{formatSigned(skill(h.mae, h.persistence_mae) * 100, 1)}%</td>
                      <td className="num">{h.rmse.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            }
          >
            <SkillColumns horizons={horizons} />
          </ChartFrame>
          <HighAqi horizons={horizons} />
          <details className="more-chart">
            <summary>看四種預報的誤差折線（MAE）</summary>
            <ChartFrame
              title="各預報時距的平均絕對誤差（AQI，越低越好）"
              legend={<Legend series={maeSeries} />}
              summary={`本模型在 ${beatsPersistence} 個時距優於持續性基準，${beatsClimatology.length} 個時距優於氣候值基準。`}
              table={
                <table>
                  <thead>
                    <tr>
                      <th scope="col">時距</th>
                      {maeSeries.map((s) => (
                        <th scope="col" key={s.key}>
                          {s.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {horizons.map((h) => (
                      <tr key={h.h}>
                        <th scope="row">{h.h} 小時</th>
                        {maeSeries.map((s) => (
                          <td className="num" key={s.key}>
                            {formatNumber(s.values[horizons.indexOf(h)] ?? null, 2)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              }
            >
              <MultiLine series={maeSeries} labels={labels} format={(v) => String(v)} yMin={0} />
            </ChartFrame>
          </details>
        </div>
      </Chapter>

      <Chapter
        title="區間：80% 區間可不可靠"
        takeaway={
          meanStatus && minCoverage !== null && maxCoverage !== null ? (
            <>
              各時距的實際覆蓋率介於 {formatPercent(minCoverage, 0)} 與 {formatPercent(maxCoverage, 0)}，平均 {formatPercent(meanCoverage, 1)}，相對目標 {formatPercent(model.target_coverage, 0)}
              判定為<strong>{COVERAGE_LABEL[meanStatus]}</strong>。
            </>
          ) : undefined
        }
        foldNote
        howTo={
          <>
            <p>覆蓋率是測試期實際值落在 80% 區間內的比例。低於目標代表區間太窄、太有自信；略高代表區間保守。判定容許低 5 個百分點、高 10 個百分點。</p>
            {longest && (
              <p data-testid="interval-method">
                區間怎麼來：P50 是模型的點預測。P10 與 P90 是預測區間的上下界，以同一半寬計算，下界最低為 0。這個寬度是校準期預報誤差絕對值的第 {Math.round(model.target_coverage * 100)}{" "}
                百分位（分割式保形預測），{longest.h} 小時時距為 ±{formatNumber(longest.interval_half_width, 1)}。
              </p>
            )}
          </>
        }
      >
        <div className="card">
          <ChartFrame
            title="80% 預測區間的實際覆蓋率（每格一個時距，%）"
            summary={`各時距的實際覆蓋率介於 ${formatPercent(Math.min(...horizons.map((h) => h.coverage)), 0)} 與 ${formatPercent(Math.max(...horizons.map((h) => h.coverage)), 0)}，目標 ${formatPercent(model.target_coverage, 0)}。`}
            table={
              <table data-testid="coverage-table">
                <thead>
                  <tr>
                    <th scope="col">時距</th>
                    <th scope="col">覆蓋率</th>
                    <th scope="col">判定</th>
                    <th scope="col">測試筆數</th>
                  </tr>
                </thead>
                <tbody>
                  {horizons.map((h) => {
                    const status = coverageStatus(h.coverage, model.target_coverage);
                    return (
                      <tr key={h.h}>
                        <th scope="row">{h.h} 小時</th>
                        <td className="num">{formatPercent(h.coverage, 1)}</td>
                        <td>
                          <span className="tag" data-tone={COVERAGE_TONE[status]}>
                            {COVERAGE_LABEL[status]}
                          </span>
                        </td>
                        <td className="num">{h.test_size.toLocaleString("zh-TW")}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            }
          >
            <div className="coverage-view">
              <div className="coverage-bullet">
                <span className="coverage-bullet-fill" data-testid="coverage-fill" style={{ width: `${Math.min(meanCoverage, 1) * 100}%` }} />
                <span className="coverage-bullet-target" style={{ left: `${model.target_coverage * 100}%` }} />
              </div>
              <p className="small coverage-bullet-text">
                平均實際涵蓋 <strong>{formatPercent(meanCoverage, 1)}</strong> · 目標 {formatPercent(model.target_coverage, 0)}（直線）
              </p>
              <ol className="coverage-cells">
                {horizons.map((h) => (
                  <li key={h.h} data-status={coverageStatus(h.coverage, model.target_coverage)}>
                    <span className="coverage-cell-value">{(h.coverage * 100).toFixed(0)}</span>
                    <span className="coverage-cell-h">{h.h}h</span>
                  </li>
                ))}
              </ol>
              <ul className="legend">
                <li><span className="coverage-swatch" data-status="calibrated" />已校準</li>
                <li><span className="coverage-swatch" data-status="too-narrow" />區間太窄</li>
                <li><span className="coverage-swatch" data-status="too-wide" />區間偏寬</li>
              </ul>
            </div>
          </ChartFrame>
          {diagnostics.length > 0 && <details className="more-chart">
            <summary>各地點與預測時距的誤差及覆蓋率</summary>
            <p className="small muted">只評估來源有提供的 AQI，排除本站自行補值。CAMS 的每小時值包含供應商內插，屬模型估計。</p>
            <button className="btn" type="button" onClick={() => downloadText("aqi-evaluation.csv",
              toCsv(["station", "hours", "mae", "coverage", "test_size", "test_end"], diagnostics), "text/csv;charset=utf-8")}>下載評估 CSV</button>
            <label className="field">
              <span>預測時距</span>
              <select className="input" value={diagnosticHours} onChange={(event) => setDiagnosticHours(Number(event.target.value))}>
                {horizons.filter(h => Object.keys(h.station_mae ?? {}).length > 0).map(h => <option key={h.h} value={h.h}>{h.h} 小時</option>)}
              </select>
            </label>
            <ScrollRegion label="逐地點預報驗證">
              <table>
                <thead><tr><th scope="col">地點</th><th scope="col">樣本</th><th scope="col">MAE</th><th scope="col">覆蓋率</th></tr></thead>
                <tbody>{diagnostics.filter(d => d.hours === diagnosticHours).map(d => <tr key={d.station}>
                  <th scope="row">{d.station}</th><td>{formatNumber(d.test_size)}</td><td>{formatNumber(d.mae,2)}</td><td>{formatPercent(d.coverage,1)}</td>
                </tr>)}</tbody>
              </table>
            </ScrollRegion>
          </details>}
        </div>
      </Chapter>

      <Chapter
        title="上游特徵有沒有幫助"
        takeaway={
          avgShortGain === null ? (
            <>這份資料沒有可比較的下游地點，無法計算上游特徵的幫助。</>
          ) : (
            <>
              {Math.abs(avgShortGain) < 0.0005 ? (
                <>
                  加入上游地點的異常量後，下游地點 1–6 小時的誤差<strong>幾乎沒有變化</strong>（平均變動不到 0.1%）。
                </>
              ) : (
                <>
                  加入上游地點的異常量後，下游地點 1–6 小時的誤差平均{avgShortGain > 0 ? "下降" : "上升"} <strong>{formatPercent(Math.abs(avgShortGain), 1)}</strong>。
                </>
              )}
            </>
          )
        }
        foldNote
        howTo={
          <>
            <p>比較同一測試期有無上游特徵的誤差：正值代表加入上游特徵後誤差變低，負值代表變高。</p>
            <p>結果反映預測表現差異，不能據此判定污染傳播的因果。</p>
          </>
        }
      >
        <details className="card">
          <summary>看各時距的誤差變化</summary>
          <ChartFrame
            title="上游特徵讓下游地點誤差下降多少"
            summary={`下游地點（${model.downstream_stations.join("、")}）在 1 小時時距誤差下降 ${formatPercent(gains[0] ?? null, 1)}，24 小時時距為 ${formatPercent(gains.at(-1) ?? null, 1)}。`}
            table={
              <table>
                <thead>
                  <tr>
                    <th scope="col">時距</th>
                    <th scope="col">不含上游</th>
                    <th scope="col">含上游</th>
                    <th scope="col">改善</th>
                  </tr>
                </thead>
                <tbody>
                  {horizons.map((h, i) => (
                    <tr key={h.h}>
                      <th scope="row">{h.h} 小時</th>
                      <td className="num">{formatNumber(h.downstream_mae_without_upstream, 2)}</td>
                      <td className="num">{formatNumber(h.downstream_mae, 2)}</td>
                      <td className="num">{formatPercent(gains[i] ?? null, 1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            }
          >
            <MultiLine
              series={[{ key: "gain", label: "誤差下降（%）", values: gains.map((g) => (g === null ? null : g * 100)), tone: 1 }]}
              labels={labels}
              reference={{ value: 0, label: "沒有幫助" }}
              format={(v) => `${v}%`}
            />
          </ChartFrame>
        </details>
      </Chapter>

      <Chapter
        title="分布漂移與模型輸入"
        takeaway={
          drifting.length ? (
            <>
              {model.drift.length} 個地點中有 <strong>{drifting.length}</strong> 個的 PM2.5 分布出現偏移
              {alerts.length ? `，其中 ${alerts.map((d) => d.station).join("、")} 達警示` : ""}，模型可能需要重新訓練。
            </>
          ) : (
            <>{model.drift.length} 個地點的 PM2.5 分布都沒有明顯偏移。</>
          )
        }
        foldNote
        howTo={
          <>
            <p>最近 7 天的平均值，相對前 14 天偏移了幾個標準差。達 0.5 為留意、達 1 為警示。</p>
            <p>每個時距一個 ridge 迴歸（直接多步預測），不把前一步的預測餵回去，所以誤差不會一路累積。</p>
          </>
        }
      >
        <details className="card drift-more">
          <summary>看各地點的偏移與模型用到的 {model.features.length} 種輸入</summary>
          <div className="drift-grid">
            <div className="card">
              <h3 className="card-title">分布漂移（PM2.5）</h3>
              <ScrollRegion label="分布漂移">
                <table data-testid="drift-table">
                  <thead>
                    <tr>
                      <th scope="col">地點</th>
                      <th scope="col">前 14 天</th>
                      <th scope="col">最近 7 天</th>
                      <th scope="col">偏移（SD）</th>
                      <th scope="col">狀態</th>
                    </tr>
                  </thead>
                  <tbody>
                    {model.drift.map((d) => (
                      <tr key={d.station}>
                        <th scope="row">{d.station}</th>
                        <td className="num">{formatNumber(d.reference_mean, 1)}</td>
                        <td className="num">{formatNumber(d.current_mean, 1)}</td>
                        <td className="num">{d.shift_sd === null ? "—" : formatSigned(d.shift_sd, 2)}</td>
                        <td>
                          <span className="tag" data-tone={DRIFT_TONE[d.status] ?? "info"}>
                            {DRIFT_LABEL[d.status] ?? d.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollRegion>
            </div>
            <div className="card">
              <h3 className="card-title">模型輸入</h3>
              <ul className="feature-list">
                {model.features.map((f) => (
                  <li key={f}>{FEATURE_LABEL[f] ?? f}</li>
                ))}
              </ul>
            </div>
          </div>
        </details>
      </Chapter>
    </div>
  );
}

export default function ModelPage() {
  useDocumentTitle("模型監控");
  const model = useDataset("model.json");
  return (
    <div className="page">
      <Gate<[Model]> states={[model]}>{(m) => <ModelView model={m} />}</Gate>
    </div>
  );
}
