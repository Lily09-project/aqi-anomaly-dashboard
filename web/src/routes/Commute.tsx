import { useState, type FormEvent } from "react";
import { useDataset, useDocumentTitle, useNow } from "../app/hooks";
import { AqiChip } from "../components/Aqi";
import { Chapter, PageHead } from "../components/Chapter";
import { PAGE_ICON } from "../components/pageIcons";
import { EmptyState, Gate } from "../components/States";
import { countyCells } from "../lib/airMap";
import { aheadOf, commuteDays, commuteHeadline, DEFAULT_HOURS, legName, parseCommute, setCommute, useCommute, WORTH_MOVING, type Commute as Trip, type CommuteDay, type Leg } from "../lib/commute";
import { dateText, dayName } from "../lib/days";
import { formatAge, formatClock, formatNumber, hoursSince } from "../lib/format";
import { useMyCounty } from "../lib/myCounty";
import type { AirMap, Category, Overview } from "../lib/types";
import "./Commute.css";

/** After this long the grid's "now" says nothing about the present. */
const OLD_AFTER_HOURS = 24;
const HOURS = Array.from({ length: 24 }, (_, hour) => ({ hour, label: `${String(hour).padStart(2, "0")}:00` }));
const WAY = { out: "去程", back: "回程" } as const;

function LegView({ leg, day, categories, nowMs }: { leg: Leg; day: string; categories: Category[]; nowMs: number }) {
  const date = leg.t.slice(0, 10);
  return (
    <section className="leg" data-past={leg.past || undefined} data-testid={`leg-${leg.way}`} aria-label={legName(leg, nowMs)}>
      <h4>{WAY[leg.way]} <span>{date !== day && `${dayName(date, nowMs)} `}{formatClock(leg.t)}</span></h4>
      <p className="leg-figure"><strong>{formatNumber(leg.peak)}</strong><AqiChip value={leg.peak} categories={categories} labelOnly /></p>
      <p className="leg-ends">{leg.from.county} {formatNumber(leg.from.value)}<span aria-hidden="true"> → </span><span className="visually-hidden">，到</span>{leg.to.county} {formatNumber(leg.to.value)}</p>
      {leg.past ? <p className="leg-note">已經過了</p> : leg.better && (
        <p className="leg-note"><strong>{leg.better.shift < 0 ? "早" : "晚"} {Math.abs(leg.better.shift)} 小時</strong>出發較好，{formatClock(leg.better.t)} 約 {formatNumber(leg.better.peak)}</p>
      )}
    </section>
  );
}

function DayCard({ day, categories, nowMs }: { day: CommuteDay; categories: Category[]; nowMs: number }) {
  return (
    <li className="commute-day" data-testid="commute-day">
      <h3>{dayName(day.date, nowMs)} <span className="muted">{dateText(day.date)}</span></h3>
      {day.legs.out && day.legs.back && <p className="small">回程與去程最高 AQI 差值（回減去） {Math.round(day.legs.back.peak) - Math.round(day.legs.out.peak)}</p>}
      <div className="commute-legs">
      {(["out", "back"] as const).map((way) => {
        const leg = day.legs[way];
        return leg ? <LegView key={way} leg={leg} day={day.date} categories={categories} nowMs={nowMs} /> : <p key={way} className="muted small">{WAY[way]}那個小時沒有預報。</p>;
      })}
      </div>
    </li>
  );
}

const PLANS_KEY = "taiwan-air-lab:commute-plans";
const PLAN_LIMIT = 6;
interface NamedTrip { name: string; trip: Trip }

function readPlans(): NamedTrip[] {
  try {
    const raw = localStorage.getItem(PLANS_KEY);
    if (!raw || raw.length > 4096) return [];
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    const names = new Set<string>();
    return value.flatMap((item: Partial<NamedTrip> | null) => {
      if (typeof item?.name !== "string" || !item.name.trim() || item.name.length > 32 || names.has(item.name)) return [];
      const trip = parseCommute(JSON.stringify(item.trip));
      if (!trip) return [];
      names.add(item.name);
      return [{ name: item.name, trip }];
    }).slice(0, PLAN_LIMIT);
  } catch {
    return [];
  }
}

function CommutePlans({ current, onLoad }: { current: Trip | null; onLoad: (trip: Trip) => void }) {
  const [plans, setPlans] = useState(readPlans);
  const [draft, setDraft] = useState("");
  const [message, setMessage] = useState("");

  function store(next: NamedTrip[], success: string): boolean {
    try {
      localStorage.setItem(PLANS_KEY, JSON.stringify(next));
    } catch {
      setMessage("瀏覽器無法保存行程。");
      return false;
    }
    setPlans(next);
    setMessage(success);
    return true;
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if (!current) return;
    const name = draft.normalize("NFKC").trim();
    if (!name || name.length > 32) return setMessage("請輸入 1 到 32 個字的行程名稱。");
    const latest = readPlans();
    if (latest.some(plan => plan.name === name)) return setMessage("已有同名行程。");
    if (latest.length >= PLAN_LIMIT) return setMessage("最多可保存六組行程。");
    if (store([...latest, { name, trip: current }], "已保存「" + name + "」。")) setDraft("");
  }

  return (
    <details className="card commute-plans">
      <summary>保存的通勤行程 · {plans.length}／{PLAN_LIMIT}</summary>
      <p className="small muted">保存目前的縣市與出發時間。載入時會改成這組設定，並用最新快照重新估算。</p>
      <form className="row" onSubmit={save}>
        <label className="field">行程名稱<input className="input" maxLength={32} value={draft}
          onChange={event => setDraft(event.target.value)} /></label>
        <button type="submit" className="btn" disabled={!current}>保存行程</button>
      </form>
      {!current && <p className="small muted">先選擇住處和目的地即可保存。</p>}
      {plans.length > 0 && <ul>{plans.map(plan => (
        <li key={plan.name}>
          <div className="row">
            <strong>{plan.name}</strong>
            <button className="btn" type="button" onClick={() => {
              onLoad(plan.trip);
              setMessage("已載入「" + plan.name + "」。");
            }}>載入 {plan.name}</button>
            <button className="btn" type="button" onClick={() => {
              store(readPlans().filter(item => item.name !== plan.name), "已移除「" + plan.name + "」。");
            }}>移除 {plan.name}</button>
          </div>
        </li>
      ))}</ul>}
      {message && <p role="status">{message}</p>}
    </details>
  );
}

function CommuteView({ map, overview }: { map: AirMap; overview: Overview }) {
  const nowMs = useNow();
  const saved = useCommute();
  const first = useMyCounty();
  const [draft, setDraft] = useState<Partial<Trip>>({});
  const counties = countyCells(map);
  const names = counties.map((c) => c.name);
  const known = (name: string | null | undefined) => (name && names.includes(name) ? name : "");
  const value = { home: known(saved?.home ?? draft.home ?? first), work: known(saved?.work ?? draft.work), out: saved?.out ?? draft.out ?? DEFAULT_HOURS.out, back: saved?.back ?? draft.back ?? DEFAULT_HOURS.back };
  const set = value.home !== "" && value.work !== "";
  const change = (patch: Partial<Trip>) => {
    const next = { ...value, ...patch };
    setDraft(next);
    setCommute(next.home && next.work ? next : null);
  };
  const age = map.now ? hoursSince(map.now, nowMs) : null;
  const old = age === null || age >= OLD_AFTER_HOURS;
  const days = set && !old ? commuteDays(map, value, nowMs) : [];
  const ahead = aheadOf(days);
  const answer = commuteHeadline(ahead, nowMs);
  const cellOf = (name: string) => counties.find((c) => c.name === name)?.cell;
  const sameCell = set && cellOf(value.home) === cellOf(value.work);

  return (
    <div className="stack">
      <PageHead
        icon={PAGE_ICON.commute} kicker="去程與回程 · 22 縣市" title="上下班這兩趟，空氣怎麼樣？"
        answer={!set ? (
          <><p className="page-answer-text" data-testid="commute-answer">選好住哪、去哪，就告訴你每一趟的空氣</p><p className="page-answer-note">設定只記在這個瀏覽器，不會上傳，也不會出現在網址裡。</p></>
        ) : old ? (
          <><p className="page-answer-text" data-testid="commute-answer">預報已經過期</p><p className="page-answer-note">這份資料是{age === null ? "較早" : formatAge(age)}的快照，下次更新後再看。</p></>
        ) : (
          <><p className="page-answer-text" data-testid="commute-answer">{answer.title}</p>{answer.note && <p className="page-answer-note">{answer.note}</p>}</>
        )}
      />
      <section className="commute-form" aria-label="通勤設定">
        <label className="field"><span className="label">住在</span>
          <select className="input" value={value.home} onChange={(e) => change({ home: e.target.value })}><option value="">選擇縣市</option>{names.map((name) => <option key={name}>{name}</option>)}</select>
        </label>
        <label className="field"><span className="label">要去</span>
          <select className="input" value={value.work} onChange={(e) => change({ work: e.target.value })}><option value="">選擇縣市</option>{names.map((name) => <option key={name}>{name}</option>)}</select>
        </label>
        <label className="field"><span className="label">幾點出門</span>
          <select className="input" value={value.out} onChange={(e) => change({ out: Number(e.target.value) })}>{HOURS.map(({ hour, label }) => <option key={hour} value={hour}>{label}</option>)}</select>
        </label>
        <label className="field"><span className="label">幾點回家</span>
          <select className="input" value={value.back} onChange={(e) => change({ back: Number(e.target.value) })}>{HOURS.map(({ hour, label }) => <option key={hour} value={hour}>{label}</option>)}</select>
        </label>
        {saved && <button type="button" className="btn" onClick={() => { setCommute(null); setDraft({ home: "", work: "" }); }}>清除設定</button>}
      </section>
      <CommutePlans current={set ? value : null} onLoad={change} />
      {set && !old && (
        <Chapter
          title="每一趟的空氣"
          takeaway={<>數字是出發那個小時，兩端縣市的 AQI 取較高的一個。{ahead.length > 0 && !ahead.some((leg) => leg.better) && "前後兩小時都沒有明顯更好的時間，照平常的時間出發就好。"}</>}
          howTo={
            <>
              <p>「早一點、晚一點」只比前後兩小時，AQI 至少低 {WORTH_MOVING} 才會提出來。</p>
              <p>回家時間早於或等於出門時間時，當作隔天才回家。</p>
              <p>數值是 CAMS 模型對約 45 公里網格的估算與預報，不是測站實測，看不出同一縣市裡不同街道的差別，也不含路上的車流與車廂內的空氣。{sameCell && `${value.home === value.work ? "出發和目的地是同一個縣市" : `${value.home}和${value.work}在同一格`}，兩端數值相同。`}</p>
              <p>越後面的日子，預報通常越不準，前一天再看一次。</p>
            </>
          }
        >
          {days.length ? <ol className="commute-days">{days.map((day) => <DayCard key={day.date} day={day} categories={overview.categories} nowMs={nowMs} />)}</ol> : <p>這份資料沒有這兩個縣市在通勤時間的數值。</p>}
        </Chapter>
      )}
    </div>
  );
}

export default function Commute() {
  useDocumentTitle("我的通勤");
  const map = useDataset("map.json");
  const overview = useDataset("overview.json");
  return (
    <div className="page commute-page">
      <Gate<[AirMap, Overview]> states={[map, overview]}>
        {(m, o) => m.status === "unavailable" || !countyCells(m).length ? (
          <EmptyState title="這次更新沒有取得縣市預報" asPageTitle><p>其他頁面的資料不受影響，下次更新會重新抓取。可以先看<a href="#/">空品總覽</a>的四個地點。</p></EmptyState>
        ) : <CommuteView map={m} overview={o} />}
      </Gate>
    </div>
  );
}
