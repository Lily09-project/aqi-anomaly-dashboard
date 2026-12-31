import { useState } from "react";
import { countyCells, nowFrame, LAYERS } from "../lib/airMap";
import { formatHour, formatNumber } from "../lib/format";
import type { AirMap } from "../lib/types";
import { MultiLine, Legend, type Series } from "./charts";
import { ScrollRegion } from "./ScrollRegion";

export function AirDesk({ map }: { map: AirMap }) {
  const seats = countyCells(map);
  const [names, pick] = useState(() => seats.slice(0, 2).map((s) => s.name));
  const [active, set] = useState(false);
  const frame = nowFrame(map);
  const labels = map.times.map((t) => formatHour(t));
  const shown = seats.filter((s) => names.includes(s.name));
  const series: Series[] = shown.map(({ cell, name }, i) => ({
    key: name,
    label: name,
    tone: ([1, 2, 3, 4] as const)[i]!,
    values: cell.layers.aqi,
  }));
  return (
    <details className="card" onToggle={(e) => set(e.currentTarget.open)}>
      <summary className="workbench-title">縣市趨勢、污染物與歷史回顧</summary>
      {active && (
        <>
          <p>最多四地，同一網格的縣市數值相同。垂直標線為資料時間，右側是預報。</p>
          <div className="workbench">
            {seats.map(({ name }) => (
              <label key={name}>
                <input
                  type="checkbox"
                  checked={names.includes(name)}
                  disabled={names.length >= 4 && !names.includes(name)}
                  onChange={(e) => pick(e.target.checked ? [...names, name] : names.filter((n) => n !== name))}
                />
                {name}
              </label>
            ))}
          </div>
          {series.length ? (
            <>
              <MultiLine series={series} labels={labels} marker={frame} />
              <Legend series={series} />
              <ScrollRegion label="多縣市逐時讀數">
                <table>
                  <thead>
                    <tr>
                      <th>時間</th>
                      {names.map((n) => (
                        <th key={n}>{n}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {labels.map((l, i) => (
                      <tr key={map.times[i]}>
                        <th scope="row">{l}</th>
                        {names.map((n) => (
                          <td key={n}>{formatNumber(shown.find((s) => s.name === n)?.cell.layers.aqi[i] ?? null)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollRegion>
            </>
          ) : (
            <p>請選擇縣市。</p>
          )}
          {shown.map(({ name, cell }) => {
            const values = cell.layers.aqi.slice(0, frame + 1);
            const past = values.flatMap((v, i) => (v == null ? [] : [{ v, i }])).sort((a, b) => a.v - b.v);
            const high = past.at(-1),
              low = past[0];
            const parts = LAYERS.slice(1).map(({ key, label }) => {
              const v = cell.layers[key][frame],
                prev = cell.layers[key][frame - 1];
              const change = v != null && prev != null ? v - prev : null;
              return {
                label,
                unit: map.units[key],
                v,
                change,
                rate: change != null && prev != null && prev > 0 ? change / prev : null,
              };
            });
            const rising = parts.filter((p) => p.rate != null && p.rate > 0).sort((a, b) => b.rate! - a.rate!)[0];
            return (
              <section key={name}>
                <h3>
                  {name} · {labels[frame]}
                </h3>
                {high && low ? (
                  <p>
                    歷史 {past.length} 筆 · 最高 {formatNumber(high.v)}（{labels[high.i]}） · 最低 {formatNumber(low.v)}（
                    {labels[low.i]}）
                  </p>
                ) : (
                  <p>歷史資料不足</p>
                )}
                <p>
                  {[0, 6, 12, 18]
                    .map((h) => {
                      const rows = past.filter((x) => Math.floor(Number(map.times[x.i]!.slice(11, 13)) / 6) === h / 6);
                      return (
                        h +
                        "–" +
                        (h + 5) +
                        " 時均值 " +
                        (rows.length ? formatNumber(rows.reduce((s, x) => s + x.v, 0) / rows.length) : "—")
                      );
                    })
                    .join(" · ")}
                </p>
                <p>
                  主要污染物 · {rising ? "較前一小時相對增幅最大為 " + rising.label : "無可比較的上升項目"}。增幅不代表 AQI 貢獻。
                </p>
                {parts.map((x) => (
                  <p key={x.label}>
                    {x.label} {formatNumber(x.v ?? null, 1)} {x.unit} · 小時差 {formatNumber(x.change, 1)}
                  </p>
                ))}
              </section>
            );
          })}
        </>
      )}
    </details>
  );
}
