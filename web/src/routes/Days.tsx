import {strings,useShelf} from "../components/useShelf";
import {useCommute,commuteDays,aheadOf} from "../lib/commute";
import { useState } from "react";
import { useDataset, useDocumentTitle, useNow, useRoute } from "../app/hooks";
import { AqiChip, ScaleLegend } from "../components/Aqi";
import { Chapter, PageHead } from "../components/Chapter";
import { ChartFrame } from "../components/charts";
import { PAGE_ICON } from "../components/pageIcons";
import { SaveImage } from "../components/SaveImage";
import { EmptyState, Gate } from "../components/States";
import { categoryOf } from "../lib/air";
import { cellId, countyCells, futureHours, nowFrame } from "../lib/airMap";
import { bestDay, dateText, DAY_HOURS, dayName, dayOutlooks, muchTheSame, rankCounties, SAME_AQI, type DayOutlook, type RankedCell } from "../lib/days";
import { outingChoices, bestOuting, DAY_END, DAY_START, outingTime } from "../lib/outing";
import { formatAge, formatClock, formatHour, formatNumber, hoursSince } from "../lib/format";
import { setMyCounty, useMyPlaces } from "../lib/myCounty";
import { routeToHash, type Route } from "../lib/router";
import { countsText, vsYesterday, yesterdayCounts } from "../lib/yesterday";
import type { AirMap, Category, MapCell, Overview } from "../lib/types";
import "../components/MyCounty.css";
import "./Days.css";

type DaysRoute = Extract<Route, { name: "days" }>;

/** After this long the grid's "now" says nothing about the present. */
const OLD_AFTER_HOURS = 24;
const FIRST_CHOICE = "臺北市";

/** Slots of the 16-hour day that are already over, so an hour is equally wide on every card. */
const gone = (day: DayOutlook) => Math.max(0, DAY_HOURS - day.hours.length - (DAY_END - 1 - Number(day.hours.at(-1)!.t.slice(11, 13))));
const span = (day: DayOutlook) => (day.best ? `${formatClock(day.best.start)}–${formatClock(day.best.end)}` : null);

/** The answer in one sentence, from the daytime peak of each day. */
function headline(county: string, days: readonly DayOutlook[], threshold: number, nowMs: number): string {
  const best = bestDay(days);
  if (!best) return `${county}目前沒有白天的預報`;
  const [low, high] = [Math.min, Math.max].map((pick) => Math.round(pick(...days.map((d) => d.peak)))) as [number, number];
  if (days.length === 1) return `${county}目前只有${dayName(best.date, nowMs)}的白天預報，最高約 ${low}`;
  if (muchTheSame(days)) return `${county}這 ${days.length} 天差不多，白天最高 AQI ${low === high ? `都約 ${low}` : `在 ${low} 到 ${high} 之間`}`;
  const name = dayName(best.date, nowMs);
  if (best.peak > threshold) return `${county}這 ${days.length} 天白天都會超過 ${threshold}，${name}最低，約 ${low}`;
  return `${county}${name}空氣最好，白天最高約 ${low}`;
}

/** Every daytime hour as a bar, one block per day; only for the saved picture. */
function DaysPicture({ days, categories, nowMs }: { days: readonly DayOutlook[]; categories: Category[]; nowMs: number }) {
  const top = Math.max(100, ...days.flatMap((d) => d.hours.map((h) => h.value ?? 0)));
  const width = 440 / days.length;
  return (
    <svg className="days-picture" data-share viewBox="0 0 440 180" width="440" height="180">
      {days.map((day, i) => {
        const step = (width - 14) / DAY_HOURS;
        const past = gone(day);
        return (
          <g key={day.date} transform={`translate(${i * width} 0)`}>
            <text x="0" y="14">{dayName(day.date, nowMs)} {dateText(day.date)}</text>
            {day.hours.map((h, k) => {
              const height = h.value === null ? 0 : (105 * h.value) / top;
              return <rect key={h.t} data-category={categoryOf(h.value, categories)?.key ?? "none"} x={(past + k) * step} y={135 - height} width={Math.max(step - 1.5, 1)} height={height} />;
            })}
            <text x="0" y="155">{DAY_START} 點</text>
            <text x={width - 14} y="155" textAnchor="end">{DAY_END} 點</text>
          </g>
        );
      })}
    </svg>
  );
}

function DayCard({ day, best, categories, nowMs }: { day: DayOutlook; best: boolean; categories: Category[]; nowMs: number }) {
  const time = span(day);
  const left = day.hours.filter((h) => h.value !== null).length;
  return (
    <li className="day-card" data-best={best || undefined} data-testid="day-card">
      <h3>{dayName(day.date, nowMs)} <span className="muted">{dateText(day.date)}</span>{best && <span className="day-best">最好的一天</span>}</h3>
      <p className="day-peak"><span className="day-peak-value">{formatNumber(day.peak)}</span><span><small className="muted">白天最高 AQI</small><AqiChip value={day.peak} categories={categories} labelOnly /></span></p>
      <div className="strip" role="img" aria-label={`${dayName(day.date, nowMs)}白天逐時 AQI：${day.hours.map((h) => `${formatClock(h.t)} ${formatNumber(h.value)}`).join("、")}`}>
        {Array.from({ length: gone(day) }, (_, i) => <span key={i} className="cell day-gone" />)}
        {day.hours.map((h) => <span key={h.t} className="cell" data-category={categoryOf(h.value, categories)?.key ?? "none"} data-outing={day.best?.hours.includes(h.t) || undefined} />)}
      </div>
      <div className="strip-hours" aria-hidden="true"><span>{DAY_START} 點</span><span>{(DAY_START + DAY_END) / 2} 點</span><span>{DAY_END} 點</span></div>
      <p className="day-advice">{time ? <>最適合出門 <strong>{time}</strong>，最高約 {formatNumber(day.best!.peak)}</> : "預報缺了幾個小時，找不到連續兩小時"}</p>
      {!day.complete && <p className="muted small">{dayName(day.date, nowMs) === "今天" ? `只算今天剩下的 ${left} 個白天小時` : `白天 ${DAY_HOURS} 小時只有 ${left} 小時有預報`}</p>}
    </li>
  );
}

/** "少 12" or "多 8"; the sentence above the list says what it is compared with. */
function Yesterday({ map, cell }: { map: AirMap; cell: MapCell }) {
  const result = vsYesterday(map, cell);
  if (!result) return null;
  return <small className="days-rank-yesterday" data-verdict={result.verdict}><span className="visually-hidden">比昨天這時候</span>{result.diff === 0 ? "一樣" : `${result.diff < 0 ? "少" : "多"} ${formatNumber(Math.abs(result.diff))}`}</small>;
}

function Ranking({ rows, county, when, map, categories, onPick }: { rows: RankedCell[]; county: string; when: string; /** Given only for "now", which has a yesterday to compare with. */ map: AirMap | null; categories: Category[]; onPick: (county: string) => void }) {
  const top = Math.max(100, ...rows.map((r) => r.value));
  const first = rows[0], last = rows.at(-1), mine = rows.find((r) => r.cell.counties.includes(county));
  const against = map && countsText(yesterdayCounts(map));
  return (
    <>
      <p className="days-rank-answer" aria-live="polite" data-testid="rank-answer">
        {first && last ? <>{when}空氣最好的是{first.cell.counties.join("、")}，約 {formatNumber(first.value)}；最高的是{last.cell.counties.join("、")}，約 {formatNumber(last.value)}。{mine && `${county}從好到差排第 ${mine.place}。`}</> : "這個時間沒有可用的數值。"}
      </p>
      {against && <p className="days-rank-against" data-testid="rank-yesterday">{against}右邊的小字是和昨天的差距。</p>}
      <ol className="days-rank" data-testid="county-rank">
        {rows.map(({ cell, value, place }) => (
          <li key={cellId(cell)} data-mine={cell.counties.includes(county) || undefined}>
            <span className="days-rank-place">{place}</span>
            <span className="days-rank-names">{cell.counties.map((name) => <button key={name} type="button" aria-pressed={name === county} aria-label={`看${name}的三天預報`} onClick={() => onPick(name)}>{name}</button>)}</span>
            <span className="days-rank-bar" aria-hidden="true"><i data-category={categoryOf(value, categories)?.key ?? "none"} style={{ width: `${(value / top) * 100}%` }} /></span>
            <span className="days-rank-value"><AqiChip value={value} categories={categories} />{map && <Yesterday map={map} cell={cell} />}</span>
          </li>
        ))}
      </ol>
    </>
  );
}

const ACTIVITIES = { walk: { label: "散步", hours: 1 }, run: { label: "跑步", hours: 2 }, ride: { label: "騎車", hours: 3 } } as const;

const periods = [
  { label: "全部", start: DAY_START, end: DAY_END },
  { label: "上午", start: DAY_START, end: 12 },
  { label: "下午", start: 12, end: 18 },
  { label: "晚間", start: 18, end: DAY_END },
];

function ActivityPlanner({ map, cell, thresholds, nowMs }: { map: AirMap; cell: MapCell; thresholds: Overview["planner_thresholds"]; nowMs: number }) {
  const [activity, setActivity] = useState<keyof typeof ACTIVITIES>("walk");
  const [hours, setHours] = useState<number>(ACTIVITIES.walk.hours);
  const [group, setGroup] = useState<keyof typeof thresholds>("sensitive");
  const threshold = thresholds[group];
  const [period, setPeriod] = useState(periods[0]!);
  const [templates,save,msg]=useShelf("activities",strings,[]);
  const trip=useCommute();
  const preset=[activity,hours,group,period.label].join("|");
  const candidates = futureHours(map, cell, nowMs).filter(({ t }) => {
    const hour = Number(t.slice(11, 13));
    return hour >= period.start && hour < period.end;
  });
  const { best, within } = bestOuting(candidates, hours, threshold, true);
  const agenda=[
    ...(trip?aheadOf(commuteDays(map,trip,nowMs)).map(leg=>({time:leg.t,label:leg.way==="out"?"去程":"回程",peak:leg.peak})):[]),
    ...outingChoices(candidates,hours,threshold).map(w=>({time:w.start,label:ACTIVITIES[activity].label+" "+hours+" 小時（候選）",peak:w.peak}))
  ].sort((a,b)=>a.time.localeCompare(b.time));
  return <section className="card stack" aria-label="戶外活動規劃">
    <h2>戶外活動規劃</h2>
    <div className="row">
      <label className="field">活動
        <select className="input" value={activity} onChange={(event) => {
          const next = event.target.value as keyof typeof ACTIVITIES;
          setActivity(next); setHours(ACTIVITIES[next].hours);
        }}>{Object.entries(ACTIVITIES).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}</select>
      </label>
      <label className="field">活動時長
        <select className="input" value={hours} onChange={(event) => setHours(Number(event.target.value))}>
          {[1, 2, 3].map((length) => <option key={length} value={length}>{length} 小時</option>)}
        </select>
      </label>
      <label className="field">AQI 門檻
        <select className="input" value={group} onChange={(event) => setGroup(event.target.value === "general" ? "general" : "sensitive")}>
          <option value="sensitive">敏感族群（{thresholds.sensitive}）</option><option value="general">一般人（{thresholds.general}）</option>
        </select>
      </label>
    </div>
    <div className="row" role="group" aria-label="偏好時段">
      {periods.map((item) => <button key={item.label} type="button" aria-pressed={period === item}
        onClick={() => setPeriod(item)}>{period === item && <span aria-hidden="true">✓ </span>}{item.label}</button>)}
    </div>
    {within && <ol aria-label="符合門檻的前三個不重疊時段">{outingChoices(candidates, hours, threshold).map(item =>
      <li key={item.start}>{outingTime(item, nowMs)} · 最高 AQI {formatNumber(item.peak)}</li>)}</ol>}
    <details><summary className="workbench-title">活動範本與空品日程</summary>
    <button className="btn" disabled={templates.includes(preset)} onClick={()=>save([preset,...templates].slice(0,12))}>保存活動條件</button>
    <p>{msg} 最多十二組，切換縣市後可沿用。</p>
    {templates.map(x=>{
      const [a,h,g,p]=x.split("|");
      const slot=periods.find(y=>y.label===p);
      if((a!=="walk"&&a!=="ride"&&a!=="run")||!slot||!["1","2","3"].includes(h??"")||(g!=="general"&&g!=="sensitive"))return null;
      return <div key={x}><button className="btn" onClick={()=>{setActivity(a);setHours(Number(h));setGroup(g);setPeriod(slot)}}>{ACTIVITIES[a].label} · {h} 小時 · {p} · {thresholds[g]}</button>
      <button className="btn" onClick={()=>save(templates.filter(v=>v!==x))}>移除範本</button></div>
    })}
    <h3>接下來的行程</h3>
    {!trip&&<a href="#/commute">設定通勤以加入日程</a>}
    {agenda.length?<ol>{agenda.map((x,i)=><li key={i}>{x.time.replace("T"," ")} · {x.label} · 最高 AQI {formatNumber(x.peak)}</li>)}</ol>:<p>沒有可用時段</p>}
    </details>
    <p role="status" data-testid="activity-window">{!best ? "所選時段沒有符合時長且數值完整的預報。"
      : <>{within ? "預報範圍內優先考慮" : "沒有符合門檻的時段。相對最低的是"}{outingTime(best, nowMs)}，最高 AQI 約 {formatNumber(best.peak)}。</>}</p>
    <p className="muted small">在 {period.start}–{period.end} 點比較連續時段的最高 AQI，門檻 {threshold}。資料來自 CAMS 網格預報。</p>
  </section>;
}

function DaysView({ map, overview, route }: { map: AirMap; overview: Overview; route: DaysRoute }) {
  const [, navigate] = useRoute();
  const nowMs = useNow();
  const places = useMyPlaces();
  const counties = countyCells(map);
  const known = (name: string | null | undefined) => counties.find((c) => c.name === name);
  const { name: county, cell } = known(route.county) ?? known(places[0]) ?? known(FIRST_CHOICE) ?? counties[0]!;
  const { categories, planner_thresholds: { sensitive: threshold } } = overview;
  const age = map.now ? hoursSince(map.now, nowMs) : null;
  const old = age === null || age >= OLD_AFTER_HOURS;
  const days = old ? [] : dayOutlooks(map, cell, nowMs);
  const best = muchTheSame(days) || days.length < 2 ? null : bestDay(days);
  const title = headline(county, days, threshold, nowMs);
  const pick = (name: string) => {
    // With one saved county this page follows it both ways; with several, looking at another one replaces none of them.
    if (places.length === 1) setMyCounty(name);
    navigate({ ...route, county: name }, { replace: true });
  };
  const shared = cell.counties.filter((name) => name !== county);

  // The ranking offers "now" and every day the chosen county has; all counties cover the same hours.
  const chosen = days.find((d) => d.date === route.day);
  const frame = nowFrame(map);
  const rows = rankCounties(map, (c) => (chosen ? (c === cell ? days : dayOutlooks(map, c, nowMs)).find((d) => d.date === chosen.date)?.peak ?? null : c.layers.aqi[frame] ?? null));
  const when = chosen ? `${dayName(chosen.date, nowMs)}白天` : old ? "這份快照裡" : "現在";
  const choices = [{ key: undefined, label: old ? "快照" : "現在" }, ...days.map((d) => ({ key: d.date, label: dayName(d.date, nowMs) }))];

  return (
    <div className="stack">
      <PageHead
        icon={PAGE_ICON.days} kicker="三天預報 · 22 縣市" title="這三天，哪天適合出門？" answerClassName="days-answer"
        answer={old ? (
          <><p className="page-answer-text">預報已經過期</p><p className="page-answer-note">這份資料是{age === null ? "較早" : formatAge(age)}的快照，下次更新後再看。</p></>
        ) : (
          <>
            <p className="page-answer-text" data-testid="days-answer">{title}</p>
            {best && span(best) && <p className="page-answer-note">{dayName(best.date, nowMs)}最適合出門的兩小時是 {span(best)}，最高約 {formatNumber(best.best!.peak)}。</p>}
          </>
        )}
      >
        <label className="field days-county">
          <span className="label">縣市</span>
          <select className="input" value={county} onChange={(e) => pick(e.target.value)}>{counties.map((c) => <option key={c.name}>{c.name}</option>)}</select>
        </label>
      </PageHead>

      {!old && <ActivityPlanner map={map} cell={cell} thresholds={overview.planner_thresholds} nowMs={nowMs} />}
      {days.length > 0 && (
        <Chapter
          title={`${county}的白天空氣`}
          takeaway={<>早上 6 點到晚上 10 點，每格 1 小時。底線標出最乾淨的連續兩小時。</>}
          howTo={
            <>
              <p>比的是每天白天最高的那個小時，差距不到 {SAME_AQI} 就當作差不多。</p>
              <p>越後面的日子，預報通常越不準；後天的數字當作參考，前一天再看一次。</p>
              <p>數值是 CAMS 模型對約 45 公里網格的預報，不是測站實測{shared.length > 0 && `；${county}和${shared.join("、")}在同一格，數值相同`}。</p>
            </>
          }
        >
          <ChartFrame
            interactive title="白天逐時 AQI" summary={days.map((d) => `${dayName(d.date, nowMs)}最高 ${formatNumber(d.peak)}`).join("、")}
            legend={<ScaleLegend categories={categories} />}
            table={
              <table>
                <thead><tr><th scope="col">時間</th><th scope="col">AQI</th><th scope="col">分級</th></tr></thead>
                <tbody>{days.flatMap((d) => d.hours).map((h) => <tr key={h.t}><th scope="row">{formatHour(h.t)}</th><td className="num">{formatNumber(h.value)}</td><td>{categoryOf(h.value, categories)?.label ?? "無資料"}</td></tr>)}</tbody>
              </table>
            }
          >
            <ol className="day-cards">{days.map((day) => <DayCard key={day.date} day={day} best={day === best} categories={categories} nowMs={nowMs} />)}</ol>
          </ChartFrame>
          <div className="days-actions">
            <SaveImage chart={<DaysPicture days={days} categories={categories} nowMs={nowMs} />} card={{
              file: "aqi-days",
              kicker: `${county} · ${formatHour(map.now!)} 的預報`,
              title,
              figures: days.map((d) => ({ label: `${dayName(d.date, nowMs)} ${dateText(d.date)} 白天最高`, value: `${formatNumber(d.peak)}（${categoryOf(d.peak, categories)?.label ?? "無資料"}）` })),
              chartTitle: "白天逐時 AQI",
              note: "CAMS 模型對約 45 公里網格的預報，不是測站實測。越後面的日子越不準，出門前請再確認。",
            }} />
            <a className="btn" href={routeToHash({ name: "planner", a: county })}>和另一地找共同時段</a>
          </div>
        </Chapter>
      )}

      <Chapter title="哪裡空氣最好" className="days-ranking" howTo={<p>選「現在」比目前的估算值，選日期比那天白天最高的小時。兩個縣市在同一個網格時數值相同，列在一起。點縣市名稱就換成那裡的三天預報。</p>}>
        <fieldset className="days-when">
          <legend className="label">比較的時間</legend>
          {choices.map(({ key, label }) => (
            <label key={label}><input type="radio" name="days-when" checked={chosen?.date === key} onChange={() => navigate({ ...route, day: key }, { replace: true })} /><span>{label}</span></label>
          ))}
        </fieldset>
        <Ranking rows={rows} county={county} when={when} map={chosen || old ? null : map} categories={categories} onPick={(name) => { pick(name); window.scrollTo({ top: 0 }); }} />
      </Chapter>
    </div>
  );
}

export default function Days({ route }: { route: DaysRoute }) {
  useDocumentTitle("哪天適合出門");
  const map = useDataset("map.json");
  const overview = useDataset("overview.json");
  return (
    <div className="page days-page">
      <Gate<[AirMap, Overview]> states={[map, overview]}>
        {(m, o) => m.status === "unavailable" || !countyCells(m).length ? (
          <EmptyState title="這次更新沒有取得縣市預報" asPageTitle><p>其他頁面的資料不受影響，下次更新會重新抓取。可以先看<a href="#/">空品總覽</a>的四個地點。</p></EmptyState>
        ) : <DaysView map={m} overview={o} route={route} />}
      </Gate>
    </div>
  );
}
