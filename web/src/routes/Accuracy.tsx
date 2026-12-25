import { useContext, useEffect, useMemo, useState } from "react";
import { LoaderContext, useDocumentTitle, useNow, type DatasetState } from "../app/hooks";
import { Chapter, PageHead } from "../components/Chapter";
import { PAGE_ICON } from "../components/pageIcons";
import { ChartFrame, Legend, MultiLine, type Series } from "../components/charts";
import { ScrollRegion } from "../components/ScrollRegion";
import { EmptyState, ErrorState, Loading } from "../components/States";
import { accuracyHeadline, beatsPersistence, latestExample, MIN_DAYS, MIN_FORECASTS, scoreForecasts, type Accuracy, type LeadScore } from "../lib/forecastAccuracy";
import { formatHour, formatNumber, formatPercent } from "../lib/format";
import { routeToHash } from "../lib/router";
import type { ForecastHistory } from "../lib/types";
import "./Accuracy.css";

const FILE = "forecast-history.json";
const TARGET_COVERAGE = 0.8;

/** Ready with null means this build has no archive: only production deployments save one, and the manifest says so. */
function useForecastHistory(): DatasetState<ForecastHistory | null> {
  const loader = useContext(LoaderContext);
  const [state, setState] = useState<DatasetState<ForecastHistory | null>>({ status: "loading" });
  useEffect(() => {
    if (!loader) return;
    let alive = true;
    loader.manifest()
      .then((manifest) => (FILE in manifest.files ? loader.load(FILE) : null))
      .then(
        (data) => alive && setState({ status: "ready", data }),
        (error: unknown) => alive && setState({ status: "error", error: error instanceof Error ? error : new Error(String(error)) }),
      );
    return () => {
      alive = false;
    };
  }, [loader]);
  return state;
}

const count = (n: number) => n.toLocaleString("zh-TW");
const leadName = ({ from, to }: LeadScore) => `提前 ${from}–${to} 小時`;

function Progress({ label, value, target, unit }: { label: string; value: number; target: number; unit: string }) {
  return (
    <div className="progress">
      <p>{label}<strong>{value} / {target} {unit}</strong></p>
      <span className="progress-track" aria-hidden="true"><span style={{ width: `${Math.min(value / target, 1) * 100}%` }} /></span>
    </div>
  );
}

/** Forecast error next to "nothing changes" on the same hours; without a comparison only the forecast is drawn. */
function LeadBars({ leads }: { leads: LeadScore[] }) {
  const top = Math.max(1, ...leads.flatMap((lead) => [lead.comparedMae ?? lead.mae ?? 0, lead.persistenceMae ?? 0]));
  const bar = (value: number | null, kind: "forecast" | "same") => value !== null && (
    <span className="lead-bar" data-kind={kind}><i style={{ width: `${(value / top) * 100}%` }} /><b>{formatNumber(value, 1)}</b></span>
  );
  return (
    <div className="lead-bars">
      {leads.map((lead) => (
        <div key={lead.from}>
          <span>{leadName(lead)}</span>
          {lead.pairs === 0 ? <span className="muted small">還沒有可對照的時段</span> : <div>{bar(lead.comparedMae ?? lead.mae, "forecast")}{bar(lead.persistenceMae, "same")}</div>}
        </div>
      ))}
    </div>
  );
}

function ScoreCells({ score }: { score: Omit<LeadScore, "from" | "to"> }) {
  return (
    <>
      <td className="num">{count(score.pairs)}</td>
      <td className="num">{formatNumber(score.mae, 2)}</td>
      <td className="num">{formatPercent(score.coverage, 1)}</td>
      <td className="num">{count(score.compared)}</td>
      <td className="num">{formatNumber(score.comparedMae, 2)}</td>
      <td className="num">{formatNumber(score.persistenceMae, 2)}</td>
    </>
  );
}

const ScoreHead = ({ first }: { first: string }) => (
  <thead>
    <tr>
      <th scope="col">{first}</th>
      <th scope="col">可對照筆數</th>
      <th scope="col">平均絕對誤差</th>
      <th scope="col">80% 區間涵蓋</th>
      <th scope="col">可和維持現狀比的筆數</th>
      <th scope="col">同一批的預報誤差</th>
      <th scope="col">維持現狀誤差</th>
    </tr>
  </thead>
);

function Head({ accuracy }: { accuracy: Accuracy | null }) {
  return (
    <PageHead
      icon={PAGE_ICON.accuracy}
      kicker="可信度 · 發布後對照"
      title="預報準不準？"
      answer={
        <>
          <p className="page-answer-label">{accuracy?.ready ? "答案" : "目前還沒有答案"}</p>
          <p className="page-answer-text" data-testid="accuracy-answer">{accuracy ? `${accuracyHeadline(accuracy)}。` : "這個版本沒有附上預報存檔，無法對照。"}</p>
          {accuracy?.ready && (
            <dl className="page-answer-figures">
              <div><dt>平均絕對誤差（AQI）</dt><dd>{formatNumber(accuracy.total.mae, 1)}</dd></div>
              <div><dt>80% 區間實際涵蓋</dt><dd>{formatPercent(accuracy.total.coverage, 0)}</dd></div>
            </dl>
          )}
          {accuracy && !accuracy.ready && (
            <div className="progress-list" data-testid="accuracy-progress">
              <Progress label="可對照的預報" value={accuracy.checked} target={MIN_FORECASTS} unit="份" />
              <Progress label="涵蓋的日期" value={accuracy.days} target={MIN_DAYS} unit="天" />
            </div>
          )}
        </>
      }
    >
      <p>每次更新都會存下當時的 24 小時預報。時間到了，就拿同一來源後來更新的 CAMS 估算值來對照，看當初說得準不準。</p>
      <p className="notice">對照對象是 CAMS 模型後來的估算，<strong>不是測站實測</strong>。這裡回答的是「預報和同一來源後來的說法差多少」。</p>
    </PageHead>
  );
}

function View({ history, nowMs }: { history: ForecastHistory; nowMs: number }) {
  // Values are hourly, so the scores only change when a new hour starts.
  const hour = Math.floor(nowMs / 3_600_000) * 3_600_000;
  const accuracy = useMemo(() => scoreForecasts(history, hour), [history, hour]);
  const names = Object.keys(history.snapshots.at(-1)?.stations ?? {});
  const [picked, setPicked] = useState<string | null>(null);
  const station = picked ?? names[0] ?? "";
  const example = useMemo(() => latestExample(history, station, hour), [history, station, hour]);
  const { leads, total, ready } = accuracy;
  const outcomes = leads.map(beatsPersistence);
  const preliminary = !ready && <span className="tag" data-tone="warn">初步數字</span>;
  const lines: Series[] = example ? [
    { key: "p50", label: "當時的預報（中位數）", values: example.p50, tone: 1 },
    { key: "later", label: "後來更新的估算", values: example.later, tone: 2 },
    { key: "p10", label: "預報 80% 區間下界", values: example.p10, tone: 4, thin: true },
    { key: "p90", label: "預報 80% 區間上界", values: example.p90, tone: 4, thin: true },
  ] : [];
  return (
    <div className="stack">
      <Head accuracy={accuracy} />
      {total.pairs === 0 ? (
        <EmptyState title="還沒有任何一個小時可以對照">
          <p>已經存下 {accuracy.saved} 份預報。下一次資料更新後，就會開始出現第一批數字。</p>
        </EmptyState>
      ) : (
        <>
          <Chapter
            title="提前越久，誤差越大嗎"
            takeaway={
              <>
                {preliminary} {count(total.pairs)} 筆對照的平均絕對誤差是 <strong>{formatNumber(total.mae, 1)}</strong> AQI，
                {formatPercent(total.coverage, 0)} 落在預報的 80% 區間內（目標 {formatPercent(TARGET_COVERAGE, 0)}）。
                {ready ? `三組提前時數中，${outcomes.filter((won) => won === true).length} 組的誤差低於「維持現狀」。` : "筆數還少，之後會再變動。"}
              </>
            }
            howTo={
              <>
                <p>平均絕對誤差是預報和後來的估算平均差幾個 AQI，越低越好。</p>
                <p>「維持現狀」假設接下來都和預報當下一樣。兩邊只比同一批小時；預報當下那個小時沒有後來的估算時，就不拿來比。</p>
                <p>同一次預報的相鄰小時彼此相關，獨立的樣本比筆數少。</p>
              </>
            }
          >
            <div className="card">
              <ChartFrame
                title="平均絕對誤差（AQI，越短越好）"
                summary={leads.map((lead) => `${leadName(lead)}：${lead.pairs === 0 ? "還沒有可對照的時段" : `預報 ${formatNumber(lead.comparedMae ?? lead.mae, 1)}，維持現狀 ${formatNumber(lead.persistenceMae, 1)}`}`).join("；")}
                legend={
                  <ul className="legend">
                    <li><span className="lead-swatch" data-kind="forecast" />預報</li>
                    <li><span className="lead-swatch" data-kind="same" />維持現狀</li>
                  </ul>
                }
                table={
                  <table data-testid="lead-table">
                    <ScoreHead first="提前時數" />
                    <tbody>{leads.map((lead) => <tr key={lead.from}><th scope="row">{lead.from}–{lead.to} 小時</th><ScoreCells score={lead} /></tr>)}</tbody>
                  </table>
                }
              >
                <LeadBars leads={leads} />
              </ChartFrame>
              <details className="more-chart">
                <summary>各地點的誤差</summary>
                <ScrollRegion label="各地點的誤差">
                  <table data-testid="accuracy-stations">
                    <ScoreHead first="地點" />
                    <tbody>{accuracy.stations.map((row) => <tr key={row.station}><th scope="row">{row.station}</th><ScoreCells score={row} /></tr>)}</tbody>
                  </table>
                </ScrollRegion>
              </details>
            </div>
          </Chapter>

          <Chapter
            title="看其中一次預報"
            takeaway={example ? <>{station}在 <strong>{formatHour(example.origin)}</strong> 做的預報，和後來的估算放在一起看。</> : <>{station}還沒有可對照的預報。</>}
            liveTakeaway
          >
            <div className="card stack">
              <label className="field accuracy-pick">
                <span className="label">地點</span>
                <select className="input" value={station} onChange={(event) => setPicked(event.target.value)}>
                  {names.map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
              </label>
              {example && (
                <ChartFrame
                  title="當時的預報與後來的估算（AQI）"
                  summary={`${example.later.filter((value) => value !== null).length} 個小時已可對照`}
                  legend={<Legend series={lines} />}
                  table={
                    <table>
                      <thead><tr><th scope="col">時間</th><th scope="col">預報（P10–P90）</th><th scope="col">後來的估算</th></tr></thead>
                      <tbody>{example.times.map((t, i) => (
                        <tr key={t}><th scope="row">{formatHour(t)}</th><td className="num">{formatNumber(example.p50[i]!)}（{formatNumber(example.p10[i]!)}–{formatNumber(example.p90[i]!)}）</td><td className="num">{formatNumber(example.later[i] ?? null)}</td></tr>
                      ))}</tbody>
                    </table>
                  }
                >
                  <MultiLine series={lines} labels={example.times.map((t) => formatHour(t))} />
                </ChartFrame>
              )}
            </div>
          </Chapter>
        </>
      )}

      <section className="card" aria-labelledby="accuracy-rules">
        <h2 id="accuracy-rules" className="card-title">什麼時候會下結論</h2>
        <p>至少要有 {MIN_FORECASTS} 份可對照的預報，而且分布在 {MIN_DAYS} 個不同日期。目前存了 {accuracy.saved} 份，其中 {accuracy.checked} 份可對照，涵蓋 {accuracy.days} 天。{ready ? "已達標，開頭的結論會隨新資料更新。" : "達標後，這一頁的開頭會自動換成正式結論。"}</p>
        <p className="muted small">後來的估算也會隨來源修正而改變，本站以最新一次的值為準；來源沒有提供的小時不列入，也不補值。模型上線前的測試結果在<a href={routeToHash({ name: "model" })}>模型監控</a>。</p>
      </section>
    </div>
  );
}

export default function AccuracyPage() {
  useDocumentTitle("預報準不準");
  const nowMs = useNow();
  const history = useForecastHistory();
  return (
    <div className="page">
      {history.status === "loading" ? <Loading /> : history.status === "error" ? <ErrorState error={history.error} /> : history.data ? <View history={history.data} nowMs={nowMs} /> : (
        <div className="stack">
          <Head accuracy={null} />
          <EmptyState title="這個版本沒有預報存檔">
            <p>只有正式站每次更新時會存下預報；本機或預覽版沒有這個檔案。可以先看<a href={routeToHash({ name: "model" })}>模型監控</a>的測試期結果。</p>
          </EmptyState>
        </div>
      )}
    </div>
  );
}
