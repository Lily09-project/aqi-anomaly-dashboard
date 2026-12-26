import { useEffect, useState } from "react";
import { useDataset, useDocumentTitle, useRoute } from "../app/hooks";
import { Chapter, PageHead } from "../components/Chapter";
import { PAGE_ICON } from "../components/pageIcons";
import { ArrivalStrips, ChartFrame, TaiwanMap } from "../components/charts";
import { ScrollRegion } from "../components/ScrollRegion";
import { EmptyState, Gate } from "../components/States";
import { categoryOf } from "../lib/air";
import { episodeFrame, lagAgreement, peakFrames } from "../lib/analysis";
import { formatHour, formatNumber } from "../lib/format";
import type { Overview, Propagation } from "../lib/types";

type Link = Propagation["links"][number];
import "./Propagation.css";

const shortName = (name: string) => name.replace(/(?:測站|網格)$/, "");

/** Lagged correlation barely above the synchronous one: the two places mostly move together. */
const nearlySynchronous = (l: Link) => l.r_synchronous !== null && l.r - l.r_synchronous < 0.05;

function pairNote(l: Link, hasTruth: boolean): string {
  const parts = [nearlySynchronous(l) ? "落後與同時相關幾乎相同，兩地多半是一起變化。" : "落後相關明顯高於同時相關。"];
  if (!hasTruth && l.wind_alignment != null && l.wind_alignment < 0.3) {
    parts.push(`順風時段也少，不能解讀為污染從${shortName(l.upstream)}吹到${shortName(l.downstream)}。`);
  }
  return parts.join("");
}

function PairCard({ link, hasTruth }: { link: Link; hasTruth: boolean }) {
  const bars: { label: string; value: number | null; text: string; tone: string }[] = [
    { label: "落後相關", value: link.r, text: link.r.toFixed(2), tone: "lag" },
    { label: "同時相關", value: link.r_synchronous, text: formatNumber(link.r_synchronous, 2), tone: "sync" },
  ];
  if (!hasTruth) bars.push({ label: "順風比例", value: link.wind_alignment ?? null, text: link.wind_alignment == null ? "—" : `${formatNumber(100 * link.wind_alignment, 0)}%`, tone: "wind" });
  return (
    <article className="card pair-card">
      <h3 className="pair-route">
        <span>{shortName(link.upstream)}</span>
        <span className="pair-arrow">
          <span className="pair-lag">早 {link.lag_hours} 小時</span>
        </span>
        <span>{shortName(link.downstream)}</span>
      </h3>
      <dl className="pair-bars">
        {bars.map((b) => (
          <div key={b.label}>
            <dt>{b.label}</dt>
            <dd className="pair-track">
              <span data-tone={b.tone} style={{ width: `${Math.max(0, Math.min(b.value ?? 0, 1)) * 100}%` }} />
            </dd>
            <dd className="num">{b.text}</dd>
          </div>
        ))}
      </dl>
      <p className="small muted">{pairNote(link, hasTruth)}</p>
    </article>
  );
}

function Replay({ overview, propagation, urlFrame }: { overview: Overview; propagation: Propagation; urlFrame: number }) {
  const [, navigate] = useRoute();
  const episode = propagation.episode;
  const last = Math.max(episode.times.length - 1, 0);
  const [frame, setFrame] = useState(Math.min(urlFrame, last));
  const [playing, setPlaying] = useState(false);
  const [syncedUrlFrame, setSyncedUrlFrame] = useState(urlFrame);
  const isPlaying = playing && frame < last;

  // Follow the URL when it changes from outside (nav link, back button, edited address).
  if (urlFrame !== syncedUrlFrame) {
    setSyncedUrlFrame(urlFrame);
    setFrame(Math.min(urlFrame, last));
    setPlaying(false);
  }

  useEffect(() => {
    if (!isPlaying) return;
    const id = window.setInterval(() => setFrame((f) => Math.min(f + 1, last)), 450);
    return () => window.clearInterval(id);
  }, [isPlaying, last]);

  // Write the frame back only once playback stops, not on every animation tick.
  useEffect(() => {
    if (isPlaying || frame === urlFrame) return;
    navigate({ name: "propagation", frame }, { replace: true });
  }, [frame, isPlaying, urlFrame, navigate]);

  const values = episodeFrame(episode, frame);
  const peaks = peakFrames(episode);
  const truth = propagation.ground_truth ?? {};
  const hasTruth = Object.keys(truth).length > 0;
  // With ground truth, order rows by the known transport lag; otherwise by observed peak time.
  const plume = hasTruth
    ? peaks.filter((p) => p.station in truth).sort((a, b) => (truth[a.station] ?? 0) - (truth[b.station] ?? 0))
    : peaks;
  const rows = plume.map((p) => ({ key: p.station, label: shortName(p.station), values: episode.aqi[p.station] ?? [], peak: p.frame }));
  const time = episode.times[frame] ?? "";
  const first = peaks[0];
  const lastPeak = peaks.at(-1);

  return (
    <Chapter
      title="資料時序回放"
      className="replay"
      takeaway={
        first && lastPeak && first.station !== lastPeak.station ? (
          <>
            這段期間最先到達高峰的是 <strong>{shortName(first.station)}</strong>（{formatHour(episode.times[first.frame] ?? "")}，AQI {formatNumber(first.aqi)}），最後是{" "}
            <strong>{shortName(lastPeak.station)}</strong>（{formatHour(episode.times[lastPeak.frame] ?? "")}，AQI {formatNumber(lastPeak.aqi)}）。
          </>
        ) : first ? (
          <>
            這段期間只有 <strong>{shortName(first.station)}</strong> 有可比較的高峰（{formatHour(episode.times[first.frame] ?? "")}，AQI {formatNumber(first.aqi)}）。
          </>
        ) : undefined
      }
      howTo={
        <p>
          回放 {formatHour(episode.start ?? "")} 至 {formatHour(episode.end ?? "")}。右圖每列一個地點、依峰值時間排序，圓點是各自的高峰，直線是目前時間。模型原始資料每 3 小時一次，中間時點為插值，不代表污染實際移動。
        </p>
      }
    >
      <div className="replay-controls" role="group" aria-label="重播控制">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            if (isPlaying) setPlaying(false);
            else {
              if (frame >= last) setFrame(0);
              setPlaying(true);
            }
          }}
        >
          {isPlaying ? "暫停" : "播放"}
        </button>
        <button type="button" className="btn" onClick={() => { setPlaying(false); setFrame((f) => Math.max(f - 1, 0)); }} disabled={frame === 0}>
          上一小時
        </button>
        <button type="button" className="btn" onClick={() => { setPlaying(false); setFrame((f) => Math.min(f + 1, last)); }} disabled={frame === last}>
          下一小時
        </button>
        <label className="field replay-slider">
          <span className="label">
            時間 <output data-testid="replay-time">{formatHour(time)}</output>
          </span>
          <input
            type="range"
            min={0}
            max={last}
            step={1}
            value={frame}
            onChange={(e) => {
              setPlaying(false);
              setFrame(Number(e.target.value));
            }}
            aria-label="回放時間"
            aria-valuetext={formatHour(time)}
          />
        </label>
      </div>
      <div className="replay-panels">
        <div className="card">
          <ChartFrame
            title={`${formatHour(time)} 各地點 AQI`}
            summary={overview.stations.map((s) => `${s.station} ${formatNumber(values[s.station] ?? null)}`).join("、")}
            table={
              <table>
                <thead>
                  <tr>
                    <th scope="col">地點</th>
                    <th scope="col">AQI</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.stations.map((s) => (
                    <tr key={s.station}>
                      <th scope="row">{s.station}</th>
                      <td className="num">{formatNumber(values[s.station] ?? null)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            }
          >
            <TaiwanMap
              stations={overview.stations.map((s) => {
                const v = values[s.station] ?? null;
                return {
                  name: s.station,
                  lon: s.longitude,
                  lat: s.latitude,
                  category: categoryOf(v, overview.categories)?.key ?? null,
                  label: `${shortName(s.station)} ${formatNumber(v)}`,
                };
              })}
            />
          </ChartFrame>
        </div>
        <div className="card">
          <ChartFrame
            title="各地點 AQI 時序（依峰值時間排序）"
            summary={plume.map((p) => `${p.station} 在 ${formatHour(episode.times[p.frame] ?? "")} 達高峰 ${formatNumber(p.aqi)}`).join("；")}
            table={
              <table data-testid="arrival-table">
                <thead>
                  <tr>
                    <th scope="col">地點</th>
                    <th scope="col">高峰時間</th>
                    <th scope="col">高峰 AQI</th>
                  </tr>
                </thead>
                <tbody>
                  {plume.map((p) => (
                    <tr key={p.station}>
                      <th scope="row">{p.station}</th>
                      <td>{formatHour(episode.times[p.frame] ?? "")}</td>
                      <td className="num">{formatNumber(p.aqi)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            }
          >
            <ArrivalStrips rows={rows} labels={episode.times.map(formatHour)} frame={frame} />
          </ChartFrame>
        </div>
      </div>
    </Chapter>
  );
}

function PropagationView({ overview, propagation, frame }: { overview: Overview; propagation: Propagation; frame: number }) {
  const agreement = lagAgreement(propagation.links);
  const hasTruth = propagation.ground_truth !== null;
  const linked = new Set(propagation.links.flatMap((l) => [l.upstream, l.downstream]));
  const isolated = overview.stations.filter((s) => !linked.has(s.station));
  const links = [...propagation.links].sort((a, b) => a.lag_hours - b.lag_hours || b.r - a.r);
  const byStrength = [...propagation.links].sort((a, b) => b.r - a.r);
  const strongest = byStrength[0];
  const headline = byStrength.slice(0, 2);

  return (
    <div className="stack">
      <PageHead
        icon={PAGE_ICON.propagation}
        kicker="時序關聯 · 空間分析"
        title="誰的 PM2.5 先變化？"
        answer={
          <>
            <p className="page-answer-label">答案</p>
            <p className="page-answer-text" data-testid="propagation-answer">
              {headline.length
                ? headline.map((l) => `${shortName(l.upstream)}的變化比${shortName(l.downstream)}早約 ${l.lag_hours} 小時`).join("，") + "。"
                : "目前沒有地點對達到先後變化的門檻。"}
            </p>
            {headline.some(nearlySynchronous) && <p className="page-answer-note">但同時相關幾乎一樣高，先後差距很小；這是資料的時序相關，不代表污染路徑。</p>}
          </>
        }
      >
        <p>比較各地 PM2.5 上升下降的先後。先後不等於污染從那裡飄過來，也不能當預警。</p>
        <details className="head-method">
          <summary>怎麼算的</summary>
          <p>先扣除各時段的基準，再比較兩地 PM2.5 變化的時間差。模型原始資料每 3 小時一次，中間時點為插值。</p>
        </details>
      </PageHead>

      <section className="kpis" aria-label="摘要">
        <div className="kpi">
          <span className="stat-label">達門檻的領先關係</span>
          <span className="stat-value">{propagation.links.length}</span>
          <span className="muted small">落後 1–{propagation.max_lag} 小時、相關係數 ≥ {propagation.min_correlation}，且優於同時相關</span>
        </div>
        {hasTruth && (
          <div className="kpi">
            <span className="stat-label">已知延遲比對</span>
            <span className="stat-value" data-testid="lag-agreement">
              {agreement.matched}/{agreement.total}
            </span>
            <span className="muted small">偵測延遲落在測試值 ±1 小時內的關係數</span>
          </div>
        )}
        <div className="kpi">
          <span className="stat-label">未形成達門檻關聯的地點</span>
          <span className="stat-value stat-text" data-testid="isolated">
            {isolated.length ? isolated.map((s) => shortName(s.station)).join("、") : "無"}
          </span>
          <span className="muted small" data-testid="isolated-note">
            {isolated.length
              ? `${isolated.length}/${overview.stations.length} 個地點沒有和任何地點達到關聯門檻`
              : `${overview.stations.length} 個地點都至少和一個地點達到關聯門檻`}
          </span>
        </div>
      </section>

      <Chapter
        title="誰的變化比較早"
        takeaway={
          strongest ? (
            <>
              最明顯的是 <strong>{shortName(strongest.upstream)}</strong> 的變化早於 <strong>{shortName(strongest.downstream)}</strong> 約 {strongest.lag_hours} 小時（r = {strongest.r.toFixed(2)}
              {strongest.r_synchronous !== null ? `，同時相關 ${strongest.r_synchronous.toFixed(2)}` : ""}）。
            </>
          ) : (
            <>目前沒有地點對同時達到相關係數 ≥ {propagation.min_correlation} 且優於同時相關的領先關係。</>
          )
        }
        howTo={
          <>
            <p>每張卡片是一組先後關係：箭頭從較早變化的地點指向較晚的地點。長條越長，相關越強；落後相關要高於同時相關，才算「先變化」。</p>
            <p>這只呈現資料的時序相關，不能證明污染傳播或因果。</p>
          </>
        }
      >
        <div className="link-panels">
          {byStrength.length > 0 && (
            <div className="pair-grid" data-testid="pair-cards">
              {byStrength.map((l) => (
                <PairCard key={`${l.upstream}-${l.downstream}`} link={l} hasTruth={hasTruth} />
              ))}
            </div>
          )}
          <div className="card">
            <h3 className="links-title">所有達門檻的關係</h3>
            {!hasTruth && <p className="small muted">順風比例指配對時段中，較早地點的風向吹往另一地點（偏差不超過 45°）的比例。排除靜風及缺測，僅供對照，無法證明污染來源。</p>}
            <ScrollRegion label="地點領先落後關係">
              <table data-testid="links-table" className="links-table">
                <thead>
                  <tr>
                    <th scope="col">較早變化 → 較晚變化</th>
                    <th scope="col">偵測延遲</th>
                    {hasTruth && <th scope="col">測試延遲</th>}
                    <th scope="col">r（落後）</th>
                    <th scope="col">r（同時）</th>
                    {!hasTruth && <th scope="col">順風比例（筆數）</th>}
                  </tr>
                </thead>
                <tbody>
                  {links.map((l) => {
                    const ok = l.truth_lag !== null && Math.abs(l.lag_hours - l.truth_lag) <= 1;
                    return (
                      <tr key={`${l.upstream}-${l.downstream}`}>
                        <th scope="row">
                          {shortName(l.upstream)} → {shortName(l.downstream)}
                        </th>
                        <td className="num">{l.lag_hours} h</td>
                        {hasTruth && (
                          <td className="num">
                            {l.truth_lag === null ? "—" : `${l.truth_lag} h`}{" "}
                            {l.truth_lag !== null && (
                              <span className="tag" data-tone={ok ? "good" : "bad"}>
                                {ok ? "吻合" : "誤差 > 1h"}
                              </span>
                            )}
                          </td>
                        )}
                        <td className="num">{l.r.toFixed(2)}</td>
                        <td className="num">{formatNumber(l.r_synchronous, 2)}</td>
                        {!hasTruth && <td className="num">{l.wind_alignment == null ? "—" : `${formatNumber(100 * l.wind_alignment, 1)}%（${l.wind_pairs}）`}</td>}
                      </tr>
                    );
                  })}
                  {links.length === 0 && (
                    <tr>
                      <td colSpan={hasTruth ? 5 : 4}>沒有達門檻的關係。</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </ScrollRegion>
            {hasTruth && <p className="muted small">測試延遲來自已知答案 fixture，僅供驗證分析方法。</p>}
          </div>
        </div>
      </Chapter>

      {propagation.episode.times.length > 0 ? (
        <Replay overview={overview} propagation={propagation} urlFrame={frame} />
      ) : (
        <EmptyState title="目前沒有可回放的時序區段" />
      )}
    </div>
  );
}

export default function PropagationPage({ frame }: { frame?: number }) {
  useDocumentTitle("空品時序關聯");
  const overview = useDataset("overview.json");
  const propagation = useDataset("propagation.json");
  return (
    <div className="page">
      <Gate<[Overview, Propagation]> states={[overview, propagation]}>
        {(o, p) => <PropagationView overview={o} propagation={p} frame={frame ?? 0} />}
      </Gate>
    </div>
  );
}
