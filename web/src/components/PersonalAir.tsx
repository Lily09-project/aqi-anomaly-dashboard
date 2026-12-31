import { useDataset } from "../app/hooks";
import { countyCells, nowFrame } from "../lib/airMap";
import { dayName, dayOutlooks } from "../lib/days";
import { formatNumber, hoursSince } from "../lib/format";
import { useMyPlaces } from "../lib/myCounty";
import { routeToHash } from "../lib/router";
import type { Category } from "../lib/types";
import { AqiChip } from "./Aqi";

type Props = { categories: Category[]; nowMs: number };

export function PersonalAir(props: Props) {
  const saved = useMyPlaces();
  return saved.length > 0 ? <PersonalAirSummary {...props} saved={saved} /> : null;
}

function PersonalAirSummary({ categories, nowMs, saved }: Props & { saved: readonly string[] }) {
  const state = useDataset("map.json");
  const map = state.status === "ready" && state.data.now && state.data.status !== "unavailable" ? state.data : null;
  if (!map) return null;
  const counties = countyCells(map);
  const shown = saved.flatMap((name) => counties.filter((county) => county.name === name));
  if (!shown.length) return null;
  const old = (hoursSince(map.now ?? "", nowMs) ?? Infinity) >= 24;
  return <section className="card stack" aria-label="我的空品首頁">
    <h2>我的空品首頁</h2>
    {old && <p>快照已超過一天。下方顯示最後一筆 AQI。</p>}
    <ul className="stack">
      {shown.map(({ name, cell }) => {
        const now = cell.layers.aqi[nowFrame(map)] ?? null;
        const outlook = old ? [] : dayOutlooks(map, cell, nowMs);
        const today = outlook.find(day => dayName(day.date, nowMs) === "今天");
        const tomorrow = outlook.find((day) => dayName(day.date, nowMs) === "明天");
        return <li key={name}>
          <a href={routeToHash({ name: "days", county: name })}>{name}</a>
          {" · "}{old ? "最近一筆" : "目前"} AQI {formatNumber(now)}{" "}<AqiChip value={now} categories={categories} labelOnly />
          {!old&&now!==null&&(()=>{const prev=cell.layers.aqi[nowFrame(map)-1];return prev!=null&&Math.abs(now-prev)>=10?<strong> · AQI 較上一小時{now>prev?"上升":"下降"} {formatNumber(Math.abs(now-prev))}</strong>:null})()}
          {today && <> · 今天{today.complete ? "白天" : "可用白天時段"}最高 {formatNumber(today.peak)}</>}
          {tomorrow && <> · 明天{tomorrow.complete ? "白天" : "可用白天時段"}最高 {formatNumber(tomorrow.peak)}</>}
        </li>;
      })}
    </ul>
    <a href={routeToHash({ name: "commute" })}>查看通勤預報</a>
    <p className="muted small">資料來自 CAMS 網格估算及預報。</p>
  </section>;
}
