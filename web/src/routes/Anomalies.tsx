import { useEffect, useRef } from "react";
import { useDataset, useDocumentTitle, useRoute } from "../app/hooks";
import { Chapter, PageHead } from "../components/Chapter";
import { PAGE_ICON } from "../components/pageIcons";
import { ChartFrame, DivergingBars, Legend, MultiLine, type Series } from "../components/charts";
import { ScrollRegion } from "../components/ScrollRegion";
import { EmptyState, Gate } from "../components/States";
import { categoryOf } from "../lib/air";
import { eventRows, filterEvents, kindCounts } from "../lib/analysis";
import { downloadText, toCsv } from "../lib/csv";
import { addHours, formatDay, formatHour, formatNumber, formatPercent, formatSigned, formatSpan } from "../lib/format";
import { routeToHash } from "../lib/router";
import type { Anomalies, AnomalyEvent, Provenance } from "../lib/types";
import "./Anomalies.css";

type Kind = "local" | "regional";
/** Mirrors REGIONAL_MIN_OTHER_STATIONS in src/analytics/attribution.py. */
const REGIONAL_MIN_OTHER_STATIONS = 2;
const KIND_LABEL: Record<Kind, string> = { local: "局部", regional: "區域" };

const DAY_MS = 86_400_000;
const dayIndex = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / DAY_MS;
const dayLabel = (day: number) => {
  const d = new Date(day * DAY_MS);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
};
const startHour = (e: AnomalyEvent) => Number(e.start.slice(11, 13));

/** The three-hour window (wrapping past midnight) in which the most events start. */
function busiestStartWindow(events: AnomalyEvent[]) {
  const perHour = Array.from({ length: 24 }, (_, h) => events.filter((e) => startHour(e) === h).length);
  let best = { from: 0, count: -1 };
  for (let h = 0; h < 24; h++) {
    const count = perHour[h]! + perHour[(h + 1) % 24]! + perHour[(h + 2) % 24]!;
    if (count > best.count) best = { from: h, count };
  }
  return { perHour, ...best };
}

/** One row per place with events, one cell per day of the data range; event days take the colour of that day's highest event. */
function EventCalendar({ events, range }: { events: AnomalyEvent[]; range: { start: string; end: string } }) {
  const first = dayIndex(range.start);
  const last = Math.max(dayIndex(range.end), first);
  const days = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const stations = [...new Set(events.map((e) => e.station))].sort((a, b) => a.localeCompare(b, "zh-Hant"));
  const ticks: number[] = [];
  for (const d of days) {
    const date = new Date(d * DAY_MS).getUTCDate();
    if ((d === first || date === 1 || date === 15) && (ticks.length === 0 || d - ticks.at(-1)! >= 10)) ticks.push(d);
  }
  return (
    <div className="calendar" style={{ ["--days" as string]: days.length }}>
      {stations.map((station) => {
        const byDay = new Map<number, AnomalyEvent>();
        for (const e of events) {
          if (e.station !== station) continue;
          const d = dayIndex(e.start);
          const prev = byDay.get(d);
          if (!prev || e.peak_aqi > prev.peak_aqi) byDay.set(d, e);
        }
        return (
          <div className="calendar-row" key={station}>
            <span className="calendar-name">{station.replace(/(?:測站|網格)$/, "")}</span>
            <span className="calendar-days">
              {days.map((d) => {
                const e = byDay.get(d);
                return (
                  <span
                    key={d}
                    className="calendar-day"
                    data-event={e ? "true" : undefined}
                    data-category={e ? categoryOf(e.peak_aqi)?.key : undefined}
                    title={e ? `${station} ${formatHour(e.start)}，高峰 AQI ${formatNumber(e.peak_aqi)}` : undefined}
                  />
                );
              })}
            </span>
          </div>
        );
      })}
      <div className="calendar-row calendar-axis" aria-hidden="true">
        <span />
        <span className="calendar-ticks">
          {ticks.map((d) => (
            <span key={d} style={{ left: `${((d - first) / days.length) * 100}%`, transform: (d - first) / days.length > 0.85 ? "translateX(-100%)" : undefined }}>
              {dayLabel(d)}
            </span>
          ))}
        </span>
      </div>
    </div>
  );
}

interface Props {
  id?: string;
  station?: string;
  kind?: Kind;
}

/** One sentence comparing the peak hour with the typical value for that hour. */
function peakVersusBaseline(event: AnomalyEvent) {
  const at = event.context.find((c) => c.t === event.peak);
  if (!at || at.pm25 === null || at.baseline === null) {
    return `高峰時（${formatHour(event.peak)}）PM2.5 為 ${formatNumber(event.peak_pm25, 1)} µg/m³。`;
  }
  const ratio = at.baseline > 0 ? at.pm25 / at.baseline : null;
  return ratio !== null && ratio >= 1.05
    ? `高峰時（${formatHour(event.peak)}）PM2.5 為 ${formatNumber(at.pm25, 1)} µg/m³，約是同時段典型值 ${formatNumber(at.baseline, 1)} 的 ${ratio.toFixed(1)} 倍。`
    : `高峰時（${formatHour(event.peak)}）PM2.5 為 ${formatNumber(at.pm25, 1)} µg/m³，同時段典型值為 ${formatNumber(at.baseline, 1)}。`;
}

function EventDetail({ event, all, filter, windowHours }: { event: AnomalyEvent; all: Map<string, AnomalyEvent>; filter: Props; windowHours: number }) {
  const startIndex = event.context.findIndex((c) => c.t >= event.start);
  const endIndex = event.context.findIndex((c) => c.t > event.end);
  const span: [number, number] = [Math.max(startIndex, 0), endIndex < 0 ? event.context.length - 1 : Math.max(endIndex - 1, 0)];
  const series: Series[] = [
    { key: "pm25", label: "PM2.5 資料", values: event.context.map((c) => c.pm25), tone: 1 },
    { key: "baseline", label: "同地點同時段的典型值（中位數）", values: event.context.map((c) => c.baseline), tone: 4 },
  ];
  const top = event.drivers[0];
  const closest = event.similar[0] ? all.get(event.similar[0].event_id) : undefined;
  return (
    <article id="event-detail" className="card event-detail" aria-labelledby="event-title" tabIndex={-1} data-testid="event-detail">
      <header className="event-detail-head">
        <span className="eyebrow">
          {formatSpan(event.start, addHours(event.end, 1))} · {event.duration_hours} 小時
        </span>
        <h2 id="event-title">
          {event.station}{" "}
          <span className="tag" data-tone={event.kind === "local" ? "warn" : "info"}>
            {KIND_LABEL[event.kind]}事件
          </span>
        </h2>
        <dl className="event-facts">
          <div>
            <dt>PM2.5 高峰時 AQI</dt>
            <dd>{formatNumber(event.peak_aqi)}</dd>
          </div>
          <div>
            <dt>高峰 PM2.5</dt>
            <dd>
              {formatNumber(event.peak_pm25, 1)} <small>µg/m³</small>
            </dd>
          </div>
          <div>
            <dt>高峰時間</dt>
            <dd>{formatHour(event.peak)}</dd>
          </div>
        </dl>
        <p className="muted small">
          {event.kind === "local"
            ? `高峰前後 ${windowHours} 小時內，異常高峰的其他地點不到 ${REGIONAL_MIN_OTHER_STATIONS} 個，歸為局部事件；僅憑模型資料無法判斷排放來源。`
            : `高峰前後 ${windowHours} 小時內（最大時序落後窗口）至少 ${REGIONAL_MIN_OTHER_STATIONS} 個其他地點也出現異常高峰，呈現多個地點同步高峰；不能據此判定污染來源。`}
        </p>
      </header>

      <Chapter
        level={3}
        title="哪些因子一起偏離"
        takeaway={
          top ? (
            <>
              同步偏離最多的是 <strong>{top.label}</strong>：相對同時段典型值偏離 {formatSigned(top.z, 1)} 個穩健標準差。
            </>
          ) : undefined
        }
      >
        <ChartFrame
          title="事件期間各因子的偏離程度"
          summary={event.drivers.map((d) => `${d.label} z=${formatSigned(d.z, 1)}`).join("、")}
          table={
            <table data-testid="drivers-table">
              <thead>
                <tr>
                  <th scope="col">排名</th>
                  <th scope="col">因子</th>
                  <th scope="col">穩健 z 分數</th>
                </tr>
              </thead>
              <tbody>
                {event.drivers.map((d, i) => (
                  <tr key={d.variable}>
                    <td className="num">{i + 1}</td>
                    <th scope="row">{d.label}</th>
                    <td className="num">{formatSigned(d.z, 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          }
        >
          <DivergingBars rows={event.drivers.map((d) => ({ key: d.variable, label: d.label, value: d.z }))} format={(v) => formatSigned(v, 1)} />
        </ChartFrame>
        <p className="how-to">
          <span className="how-to-title">怎麼讀</span>
          長條往右代表高於這個地點同時段的典型值，往左代表低於；z 分數以中位數與 MAD 計算，不受其他極端值影響。
        </p>
      </Chapter>

      <Chapter level={3} title="事件前後的 PM2.5" takeaway={peakVersusBaseline(event)}>
        <ChartFrame
          title="事件前後的 PM2.5（µg/m³）"
          summary={`紅色區塊是偵測到的事件期間；來源數值高於同時段典型值。`}
          legend={<Legend series={[...series, { key: "span", label: "偵測到的事件期間", mark: "span" }]} />}
          table={
            <table>
              <thead>
                <tr>
                  <th scope="col">時間</th>
                  <th scope="col">PM2.5</th>
                  <th scope="col">典型值</th>
                </tr>
              </thead>
              <tbody>
                {event.context.map((c) => (
                  <tr key={c.t}>
                    <th scope="row">{formatHour(c.t)}</th>
                    <td className="num">{formatNumber(c.pm25, 1)}</td>
                    <td className="num">{formatNumber(c.baseline, 1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          }
        >
          <MultiLine series={series} labels={event.context.map((c) => formatHour(c.t))} span={span} format={(v) => String(v)} />
        </ChartFrame>
      </Chapter>

      <Chapter
        level={3}
        title="歷史上最相似的事件"
        takeaway={
          closest && event.similar[0] ? (
            <>
              最像的是 <strong>{closest.station} {formatHour(closest.start)}</strong>（距離 {event.similar[0].distance.toFixed(2)}，主要偏離 {closest.drivers[0]?.label ?? "—"}）。
            </>
          ) : undefined
        }
      >
        {event.similar.length === 0 ? (
          <p className="muted">沒有其他事件可比較。</p>
        ) : (
          <ol className="similar-list" data-testid="similar-list">
            {event.similar.map((s) => {
              const other = all.get(s.event_id);
              return (
                <li key={s.event_id}>
                  <a href={routeToHash({ name: "anomalies", id: s.event_id, station: filter.station, kind: filter.kind })}>
                    {other ? `${other.station} ${formatHour(other.start)}` : s.event_id}
                  </a>{" "}
                  <span className="muted small">
                    距離 {s.distance.toFixed(2)}
                    {other && ` · ${KIND_LABEL[other.kind]} · 主要偏離 ${other.drivers[0]?.label ?? "—"}`}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
        <p className="how-to">
          <span className="how-to-title">怎麼讀</span>
          相似度以高峰時各因子的 z 分數組成的特徵向量計算（歐氏距離越小越像），也就是「異常的樣子」相不相同。
        </p>
      </Chapter>
    </article>
  );
}

function AnomaliesView({ data, provenance, id, station: requestedStation, kind }: Props & { data: Anomalies; provenance: Provenance }) {
  const [, navigate] = useRoute();
  const stationFilter = useRef<HTMLSelectElement>(null);
  const stations = [...new Set(data.events.map((e) => e.station))].sort((a, b) => a.localeCompare(b, "zh-Hant"));
  // A shared or hand-edited link can name a place with no events (or a typo). The select cannot show that value,
  // so filter by all places and say why, instead of an empty list under a select that reads "全部地點".
  const unknownStation = requestedStation !== undefined && !stations.includes(requestedStation) ? requestedStation : undefined;
  const station = unknownStation === undefined ? requestedStation : undefined;
  const filtered = filterEvents(data.events, { station, kind });
  const all = new Map(data.events.map((e) => [e.id, e]));
  const selected = (id && filtered.find((e) => e.id === id)) || (id && all.get(id)) || filtered[0];
  // Picking an event from the list changes only the hash, so the route-change focus reset does not run. When the
  // list and the detail are stacked (phones) the detail would change out of sight, so move to it ourselves.
  const pickedFromList = useRef(false);
  useEffect(() => {
    if (!pickedFromList.current) return;
    pickedFromList.current = false;
    document.getElementById("event-detail")?.focus();
  }, [selected?.id]);
  const v = data.validation;
  const localCount = data.events.filter((e) => e.kind === "local").length;
  const perStation = new Map<string, number>();
  for (const e of data.events) perStation.set(e.station, (perStation.get(e.station) ?? 0) + 1);
  const busiestCount = Math.max(0, ...perStation.values());
  const busiest = [...perStation].filter(([, n]) => n === busiestCount).map(([name]) => name);
  const counts = kindCounts(filterEvents(data.events, { station }));
  const highest = data.events.reduce<AnomalyEvent | undefined>((top, e) => (!top || e.peak_aqi > top.peak_aqi ? e : top), undefined);
  const startWindow = busiestStartWindow(data.events);
  const update = (patch: Props) => navigate({ name: "anomalies", id: undefined, station, kind, ...patch }, { replace: true });

  return (
    <div className="stack">
      <PageHead
        icon={PAGE_ICON.anomalies}
        kicker="異常事件 · 相關因子"
        title="什麼時候異常偏高？"
        answer={
          data.events.length > 0 && highest ? (
            <>
              <p className="page-answer-label">答案</p>
              <p className="page-answer-text" data-testid="anomaly-answer">
                {formatDay(provenance.range.start).slice(5).replace("-", "/")}–{formatDay(provenance.range.end).slice(5).replace("-", "/")} 共 {data.events.length} 起
                {busiestCount * 2 >= data.events.length ? `，${busiestCount} 起在${busiest.map((b) => b.replace(/(?:測站|網格)$/, "")).join("、")}` : `，最常出現在${busiest.map((b) => b.replace(/(?:測站|網格)$/, "")).join("、")}（${busiestCount} 起）`}
                {startWindow.count * 2 >= data.events.length ? `，多半從 ${startWindow.from}–${(startWindow.from + 2) % 24} 時開始` : ""}。
              </p>
              <dl className="page-answer-figures">
                <div>
                  <dt>最高的 PM2.5 高峰時 AQI</dt>
                  <dd>{formatNumber(highest.peak_aqi)}</dd>
                </div>
                <div>
                  <dt>發生於</dt>
                  <dd className="page-answer-small">
                    <a href={routeToHash({ name: "anomalies", id: highest.id })}>
                      {highest.station.replace(/(?:測站|網格)$/, "")} {formatHour(highest.peak)}
                    </a>
                  </dd>
                </div>
              </dl>
            </>
          ) : (
            <>
              <p className="page-answer-label">答案</p>
              <p className="page-answer-text" data-testid="anomaly-answer">這段資料沒有偵測到異常事件。</p>
            </>
          )
        }
      >
        <p>PM2.5 比同一地點、同一時段的平常高出很多，就算一次異常。幾個地點同時出現是「區域事件」，只有一地是「局部事件」。</p>
        <details className="head-method">
          <summary>怎麼算的</summary>
          <p>每個地點、每個時段的「正常範圍」不同：PM2.5 的穩健 z 分數（離中位數多遠，以 MAD 為單位）超過 {data.threshold} 就標記為異常；高峰前後 {data.regional_window_hours} 小時內若有至少 {REGIONAL_MIN_OTHER_STATIONS} 個其他地點也異常，標為區域事件，否則為局部事件。</p>
        </details>
      </PageHead>

      {v && (
        <section className="kpis" aria-label="偵測器驗證">
          <div className="kpi">
            <span className="stat-label">注入事件的召回率</span>
            <span className="stat-value" data-testid="recall">
              {formatPercent(v.recall, 0)}
            </span>
            <span className="muted small">合成資料中刻意注入 {v.injected_events} 個局部事件，偵測到的比例</span>
          </div>
          <div className="kpi">
            <span className="stat-label">「局部」標記的精確率</span>
            <span className="stat-value">{formatPercent(v.local_precision, 0)}</span>
            <span className="muted small">{v.local_events} 個被判為局部的事件中，屬於注入事件的比例</span>
          </div>
          <div className="kpi">
            <span className="stat-label">誠實揭露</span>
            <span className="stat-value">{v.injected_labelled_regional}</span>
            <span className="muted small">個注入的局部事件恰好與區域污染團重疊，被歸為「區域」</span>
          </div>
        </section>
      )}

      {data.events.length > 0 && (
        <Chapter
          title="哪幾天、幾點開始"
          takeaway={
            startWindow.count * 2 >= data.events.length ? (
              <>
                {data.events.length} 起中有 <strong>{startWindow.count}</strong> 起在 {startWindow.from}–{(startWindow.from + 2) % 24} 時開始。
              </>
            ) : (
              <>開始時刻分散，沒有哪個三小時區段占一半以上。</>
            )
          }
        >
          <div className="when-grid">
            <div className="card">
              <ChartFrame
                interactive
                title={`事件日曆：${formatDay(provenance.range.start)} – ${formatDay(provenance.range.end)}`}
                summary={`每格一天，有事件的日子依當天最高的 PM2.5 高峰時 AQI 上色；共 ${data.events.length} 起。`}
                table={
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">地點</th>
                        <th scope="col">開始</th>
                        <th scope="col">高峰 AQI</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.events.map((e) => (
                        <tr key={e.id}>
                          <th scope="row">{e.station}</th>
                          <td>{formatHour(e.start)}</td>
                          <td className="num">{formatNumber(e.peak_aqi)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                }
              >
                <ScrollRegion label="事件日曆">
                  <EventCalendar events={data.events} range={provenance.range} />
                </ScrollRegion>
              </ChartFrame>
              <p className="muted small">每格一天，顏色是當天最高的 AQI 等級；每起事件的細節見下方事件列表。</p>
            </div>
            <div className="card">
              <ChartFrame
                title="事件在幾點開始"
                summary={startWindow.perHour.map((n, h) => (n ? `${h} 時 ${n} 起` : "")).filter(Boolean).join("、")}
                table={
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">開始時刻</th>
                        <th scope="col">事件數</th>
                      </tr>
                    </thead>
                    <tbody>
                      {startWindow.perHour.map((n, h) => (
                        <tr key={h}>
                          <th scope="row">{h} 時</th>
                          <td className="num">{n}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                }
              >
                <div className="start-hours">
                  {startWindow.perHour.map((n, h) => {
                    const inWindow = (h - startWindow.from + 24) % 24 < 3;
                    return <span key={h} data-busy={inWindow || undefined} style={{ height: n ? `${(n / Math.max(...startWindow.perHour)) * 100}%` : "2px" }} />;
                  })}
                </div>
                <div className="start-hours-axis" aria-hidden="true">
                  <span>0 時</span>
                  <span>6</span>
                  <span>12</span>
                  <span>18</span>
                  <span>23 時</span>
                </div>
              </ChartFrame>
              <p className="muted small">每根一小時，高度是在該時開始的事件數；顏色較突出的是最集中的三小時。</p>
            </div>
          </div>
        </Chapter>
      )}

      <Chapter
        title="事件總覽"
        takeaway={
          data.events.length > 0 && highest ? (
            <span data-testid="anomaly-takeaway">
              資料期間共偵測到 <strong>{data.events.length}</strong> 起事件：局部 {localCount}、區域 {data.events.length - localCount}。最常出現在 <strong>{busiest.join("、")}</strong>（{busiestCount} 起）；PM2.5 高峰時 AQI 最高的是{" "}
              <a href={routeToHash({ name: "anomalies", id: highest.id })}>
                {highest.station} {formatHour(highest.peak)}（AQI {formatNumber(highest.peak_aqi)}）
              </a>
              。
            </span>
          ) : (
            "資料期間沒有偵測到異常事件。"
          )
        }
      >
        <div className="filters">
          <label className="field">
            <span className="label">地點</span>
            <select ref={stationFilter} className="input" value={station ?? ""} onChange={(e) => update({ station: e.target.value || undefined })}>
              <option value="">全部地點</option>
              {stations.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="segmented">
            <legend>類型</legend>
            <div className="segmented-track">
              {([undefined, "local", "regional"] as (Kind | undefined)[]).map((k) => {
                const count = k ? counts[k] : counts.local + counts.regional;
                return (
                  <label key={k ?? "all"}>
                    {/* An empty kind stays selectable only while it is the one in the URL, so the reader can see why the list is empty. */}
                    <input type="radio" name="kind" checked={kind === k} disabled={count === 0 && kind !== k} onChange={() => update({ kind: k })} />
                    <span>
                      {k ? KIND_LABEL[k] : "全部"}（{count}）
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
          <button
            type="button"
            className="btn"
            onClick={() =>
              downloadText(
                "anomaly-events.csv",
                toCsv(["id", "station", "kind", "start", "end", "duration_hours", "peak_aqi", "peak_pm25", "top_driver", "end_exclusive"], eventRows(filtered)),
                "text/csv;charset=utf-8",
              )
            }
            disabled={filtered.length === 0}
          >
            下載 CSV（{filtered.length} 筆）
          </button>
        </div>
        {unknownStation !== undefined && (
          <p className="callout" role="status" data-testid="unknown-station">
            網址中的地點「{unknownStation}」在這段資料沒有異常事件，或不是本站的地點，下面改為顯示全部地點。
          </p>
        )}
        {counts.regional === 0 && (
          <p className="muted small" data-testid="no-regional">
            {station ? `${station}在` : ""}這段資料沒有區域事件：區域事件需要高峰前後 {data.regional_window_hours} 小時內至少 {REGIONAL_MIN_OTHER_STATIONS} 個其他地點也異常。
          </p>
        )}
      </Chapter>

      {filtered.length === 0 ? (
        <EmptyState title={data.events.length ? "沒有符合條件的事件" : "這段資料沒有異常事件"}>
          {data.events.length > 0 && (
            <button type="button" className="btn" onClick={() => {
              stationFilter.current?.focus();
              update({ station: undefined, kind: undefined });
            }}>
              查看全部異常事件
            </button>
          )}
        </EmptyState>
      ) : (
        <div className="anomalies-layout">
          <section aria-labelledby="events-title" className="event-index">
            <h2 id="events-title">事件列表（{filtered.length}）</h2>
            <p className="muted small event-list-hint">點選事件，查看當時哪些因子一起偏離、前後 PM2.5 走勢與最相似的歷史事件。</p>
            <ScrollRegion label="異常事件列表">
              <ul className="event-list" data-testid="event-list">
                {filtered.map((e) => (
                  <li key={e.id}>
                    <a
                      className="event-item"
                      href={routeToHash({ name: "anomalies", id: e.id, station, kind })}
                      aria-current={selected?.id === e.id ? "true" : undefined}
                      onClick={() => { pickedFromList.current = true; }}
                    >
                      <span className="event-item-head">
                        <strong>{e.station}</strong>
                        <span className="tag" data-tone={e.kind === "local" ? "warn" : "info"}>
                          {KIND_LABEL[e.kind]}
                        </span>
                        <span className="event-item-aqi">AQI {formatNumber(e.peak_aqi)}</span>
                      </span>
                      <span className="small">
                        {formatHour(e.start)} · {e.duration_hours} 小時
                      </span>
                      <span className="muted small">主要偏離：{e.drivers[0]?.label ?? "—"}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </ScrollRegion>
          </section>
          {selected && <EventDetail key={selected.id} event={selected} all={all} filter={{ station, kind }} windowHours={data.regional_window_hours} />}
        </div>
      )}
    </div>
  );
}

export default function AnomaliesPage(props: Props) {
  useDocumentTitle("異常事件與相關因子");
  const data = useDataset("anomalies.json");
  const provenance = useDataset("provenance.json");
  return (
    <div className="page">
      <Gate<[Anomalies, Provenance]> states={[data, provenance]}>{(d, p) => <AnomaliesView data={d} provenance={p} {...props} />}</Gate>
    </div>
  );
}
