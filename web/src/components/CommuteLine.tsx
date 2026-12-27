import { aheadOf, commuteDays, legName, useCommute } from "../lib/commute";
import { categoryOf } from "../lib/air";
import { formatNumber } from "../lib/format";
import { routeToHash } from "../lib/router";
import type { AirMap, Category } from "../lib/types";

const HREF = routeToHash({ name: "commute" });

/** The next trip in one line on the overview, or the way to set one up. */
export function CommuteLine({ map, old, categories, nowMs }: { map: AirMap | null; old: boolean; categories: Category[]; nowMs: number }) {
  const commute = useCommute();
  if (!commute) return <p className="muted small commute-line">每天通勤？<a href={HREF}>設定住哪、去哪</a>，看去程和回程的空氣。</p>;
  const next = map && !old ? aheadOf(commuteDays(map, commute, nowMs))[0] : undefined;
  return (
    <p className="commute-line" data-set data-testid="commute-line">
      <strong>我的通勤</strong>{" "}
      {next ? <>{legName(next, nowMs)}，AQI 約 {formatNumber(next.peak)}（{categoryOf(next.peak, categories)?.label ?? "無資料"}）。</> : map ? "目前沒有可用的預報。" : "載入中。"}
      <a href={HREF}>看每一趟</a>
    </p>
  );
}
