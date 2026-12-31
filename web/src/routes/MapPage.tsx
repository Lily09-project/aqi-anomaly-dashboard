import {AirDesk} from "../components/AirDesk";
import { useEffect, useMemo, useRef, useState } from "react";
import { useDataset, useDocumentTitle, useNow, useRoute } from "../app/hooks";
import { AqiChip, ScaleLegend } from "../components/Aqi";
import { Chapter, PageHead } from "../components/Chapter";
import { ChartFrame, Legend, MultiLine, type Series } from "../components/charts";
import { GridMap } from "../components/GridMap";
import { PAGE_ICON } from "../components/pageIcons";
import { ScrollRegion } from "../components/ScrollRegion";
import { EmptyState, Gate } from "../components/States";
import { categoryOf } from "../lib/air";
import { useMyPlaces } from "../lib/myCounty";
import { cellId, cellName, change, concentrationSteps, countyCells, inFrame, LAYERS, nowFrame, rankCells, stepOf } from "../lib/airMap";
import { downloadText, toCsv } from "../lib/csv";
import { formatAge, formatHour, formatNumber, formatSigned, hoursSince } from "../lib/format";
import { MAX_MAP_CELLS, type Route } from "../lib/router";
import { countsText, yesterdayCounts } from "../lib/yesterday";
import type { AirMap, Anomalies, MapCell, Overview } from "../lib/types";
import "./MapPage.css";

type MapRoute = Extract<Route, { name: "map" }>;
const PLAY_DELAYS = [1200, 600, 300] as const;

function MapView({ map, overview, anomalies, route }: { map: AirMap; overview: Overview; anomalies: Anomalies; route: MapRoute }) {
  const [, navigate] = useRoute();
  const nowMs = useNow();
  const now = nowFrame(map);
  const last = map.times.length - 1;
  /** A day ahead, or the end when the grid stops earlier. */
  const tomorrow = Math.min(now + 24, last);
  const urlFrame = route.time ? map.times.indexOf(route.time) : now;
  const start = urlFrame < 0 ? now : urlFrame;
  const [split,setSplit]=useState(false);
  const [peer,setPeer]=useState(start);
  const [frame, setFrame] = useState(start);
  const [synced, setSynced] = useState(start);
  const [playing, setPlaying] = useState(false);
  const [delay, setDelay] = useState<number>(600);
  const [focus, setFocus] = useState<{ id: string; at: number } | null>(null);
  const [locating, setLocating] = useState("");
  if (start !== synced) {
    setSynced(start);
    setFrame(start);
    setPlaying(false);
  }
  const isPlaying = playing && frame < last;
  const layer = LAYERS.find((item) => item.key === route.layer) ?? LAYERS[0]!;
  const byId = useMemo(() => new Map(map.cells.map((cell) => [cellId(cell), cell])), [map.cells]);
  const fallback = map.cells.find((cell) => cell.counties.includes("臺北市")) ?? map.cells[0];
  const picked = (route.cells ?? []).flatMap((id) => byId.get(id) ?? []);
  const chosen: MapCell[] = picked.length ? picked : fallback ? [fallback] : [];
  const chosenIds = chosen.map(cellId);

  useEffect(() => {
    if (!isPlaying) return;
    const id = window.setInterval(() => setFrame((f) => Math.min(f + 1, last)), delay);
    return () => window.clearInterval(id);
  }, [isPlaying, last, delay]);

  const update = (patch: Partial<MapRoute>) =>
    navigate({ name: "map", layer: route.layer, cells: route.cells, time: frame === now ? undefined : map.times[frame], ...patch }, { replace: true });
  // The address follows the slider once it rests, not on every step.
  useEffect(() => {
    if (isPlaying || frame === start) return;
    const id = window.setTimeout(() => navigate({ ...route, time: frame === now ? undefined : map.times[frame] }, { replace: true }), 250);
    return () => window.clearTimeout(id);
  }, [frame, isPlaying, start, now, map.times, navigate, route]);

  const time = map.times[frame] ?? "";
  const unit = map.units[layer.key];
  const show = (value: number | null) => formatNumber(value, layer.digits);
  // Concentration colours use the range of the whole snapshot and stay constant across frames.
  const layerSteps = useMemo(() => ({
    aqi: [],
    pm25: concentrationSteps(map.cells, "pm25"),
    pm10: concentrationSteps(map.cells, "pm10"),
    o3: concentrationSteps(map.cells, "o3"),
  }), [map.cells]);
  const steps = layerSteps[layer.key];
  const tone = (value: number | null) => {
    if (value === null) return "none";
    return layer.key === "aqi" ? categoryOf(value, overview.categories)?.key ?? "none" : `step-${stepOf(value, steps) ?? 0}`;
  };
  // Events come from the four modelled locations, so match them to cells by county.
  const county = useMemo(() => new Map(overview.stations.map((s) => [s.station, s.county])), [overview.stations]);
  const active = anomalies.events.filter((event) => event.start.slice(0, 16) <= time && time <= event.end.slice(0, 16));
  const eventCounties = new Set(active.map((event) => county.get(event.station)));
  const hasEvent = (cell: MapCell) => cell.counties.some((name) => eventCounties.has(name));

  const ranked = rankCells(map.cells, layer.key, frame);
  const nowTop = useMemo(() => rankCells(map.cells, "aqi", now)[0], [map.cells, now]);
  const later = useMemo(() => {
    let best: { cell: MapCell; delta: number } | undefined;
    for (const cell of map.cells) {
      const delta = change(cell, "aqi", now, tomorrow);
      if (delta !== null && (!best || delta > best.delta)) best = { cell, delta };
    }
    return best;
  }, [map.cells, now, tomorrow]);
  const remote = useMemo(() => map.cells.filter((cell) => !inFrame(cell)), [map.cells]);
  const saved = useMyPlaces();
  const counties = useMemo(() => countyCells(map).map(({ name, cell }) => ({ name, id: cellId(cell) })), [map]);
  const age = map.now ? hoursSince(map.now, nowMs) : null;
  const yesterday = useMemo(() => countsText(yesterdayCounts(map)), [map]);
  const against = age !== null && age < 24 ? yesterday : null;

  const toggle = (id: string) => {
    const next = chosenIds.includes(id) ? chosenIds.filter((c) => c !== id) : [...chosenIds, id].slice(-MAX_MAP_CELLS);
    update({ cells: next.length ? next : undefined });
  };
  const goTo = (id: string) => {
    setFocus((f) => ({ id, at: (f?.at ?? 0) + 1 }));
    if (!chosenIds.includes(id)) toggle(id);
  };
  // A position can arrive seconds later, so it must use the page as it is then, and nothing once the page is left.
  const latestGoTo = useRef<typeof goTo | null>(null);
  useEffect(() => {
    latestGoTo.current = goTo;
    return () => { latestGoTo.current = null; };
  });
  const locate = () => {
    if (!navigator.geolocation) return setLocating("這個瀏覽器不支援定位，請改選縣市。");
    setLocating("定位中…");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (!latestGoTo.current) return;
        const half = map.cell_degrees / 2 + 1e-6;
        const cell = map.cells.find((c) => Math.abs(c.latitude - coords.latitude) <= half && Math.abs(c.longitude - coords.longitude) <= half);
        setLocating(cell ? `你在「${cellName(cell)}」所在的網格。位置只在這個瀏覽器裡使用。` : "你的位置不在這份地圖的網格內，請改選縣市。");
        if (cell) latestGoTo.current(cellId(cell));
      },
      () => setLocating("無法取得位置，請改選縣市。"),
      { maximumAge: 600_000, timeout: 10_000 },
    );
  };

  const series: Series[] = chosen.map((cell, i) => ({ key: cellId(cell), label: cellName(cell), values: cell.layers[layer.key], tone: (i + 1) as Series["tone"] }));
  const phase = frame > now ? "CAMS 預報" : frame === now ? "目前" : "過去";

  return (
    <div className="stack">
      <PageHead
        icon={PAGE_ICON.map} kicker="空品地圖 · CAMS 網格" title="全臺灣，現在哪裡比較差？"
        answer={
          <>
            <p className="page-answer-label">目前最高</p>
            {nowTop && nowTop.value !== null ? <p className="page-answer-text" data-testid="map-answer">{cellName(nowTop.cell)} AQI {formatNumber(nowTop.value)}</p> : <p className="page-answer-text">沒有可用數值</p>}
            {later && <p className="page-answer-note">
              {later.delta > 0 ? <>24 小時後 CAMS 預報上升最多的是{cellName(later.cell)}（{formatSigned(later.delta, 0)}）。</> : "24 小時後，CAMS 預報所有網格都不高於現在。"}
            </p>}
          </>
        }
      >
        <p>CAMS 模型估算，不是測站實測；一格約 40–45 公里。</p>
      </PageHead>

      {age !== null && age >= 24 && <p className="notice" data-testid="map-stale">這份地圖是{formatAge(age)}的快照，「目前」與預報時段都已過時。</p>}

      <Chapter
        title="地圖" className="map-main"
        takeaway={<><strong>{formatHour(time)}</strong>（{phase}）{ranked[0]?.value != null ? `，${layer.label} 最高的是${cellName(ranked[0].cell)}，${show(ranked[0].value)}${unit ? ` ${unit}` : ""}。` : "沒有可用數值。"}</>}
        howTo={
          <>
            <p>每一格是 CAMS 全球模型的一個網格，邊長 {map.cell_degrees}°，一格只有一個數值。</p>
            <p>點選網格可加入下方比較，最多 {MAX_MAP_CELLS} 格。放大後可拖曳，手機用兩指縮放，電腦可按 Ctrl 加滾輪。</p>
            <p>格子裡沒有縣市政府所在地時，以最近的縣市與中心座標命名，不代表整格都屬於該縣市。臺南市與高雄市的市政府位在同一格，數值必然相同。</p>
            <p>三角形代表此時有本站偵測到的 PM2.5 異常事件，只涵蓋有建模的 {overview.stations.length} 個地點。海岸線為簡化示意，網格位置是準確的。</p>
          </>
        }
      >
        <fieldset className="map-layers">
          <legend className="label">圖層</legend>
          {LAYERS.map((item) => (
            <label key={item.key}>
              <input type="radio" name="map-layer" checked={item.key === layer.key} onChange={() => update({ layer: item.key === "aqi" ? undefined : item.key })} />
              <span>{item.label}</span>
            </label>
          ))}
        </fieldset>
        <div className="map-panels">
          <div className="card">
            <ChartFrame
              interactive title={`${layer.label}${unit ? `（${unit}）` : ""} · ${formatHour(time)}`}
              summary={ranked.slice(0, 5).map(({ cell, value }) => `${cellName(cell)} ${show(value)}`).join("、")}
              legend={layer.key === "aqi" ? <ScaleLegend categories={overview.categories} /> : (
                <div>
                  <ul className="scale-legend" aria-label={`${layer.label}濃度級距`}>
                    {steps.map((upper, i) => <li key={upper} data-step={i}><span className="swatch" aria-hidden="true" />{i === 0 ? 0 : steps[i - 1]}–{upper}</li>)}
                  </ul>
                  <p className="small muted">顏色只表示濃度高低，不是健康分級；官方分級使用多小時平均值。</p>
                </div>
              )}
              table={
                <table data-testid="map-table">
                  <thead><tr><th scope="col">網格</th><th scope="col">中心座標</th><th scope="col">{layer.label}</th>{layer.key === "aqi" && <th scope="col">分級</th>}</tr></thead>
                  <tbody>
                    {ranked.map(({ cell, value }) => (
                      <tr key={cellId(cell)}>
                        <th scope="row">{cellName(cell)}</th>
                        <td className="num">{cell.latitude.toFixed(1)}, {cell.longitude.toFixed(1)}</td>
                        <td className="num">{show(value)}</td>
                        {layer.key === "aqi" && <td>{categoryOf(value, overview.categories)?.label ?? "無資料"}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              }
            >
              <GridMap degrees={map.cell_degrees} selected={chosenIds} onSelect={toggle} focus={focus}
                cells={map.cells.map((cell) => { const value = cell.layers[layer.key][frame] ?? null; return { cell, tone: tone(value), value: show(value), event: hasEvent(cell) }; })} />
              <div className="replay-controls" role="group" aria-label="時間控制">
                <button type="button" className="btn btn-primary" onClick={() => { if (isPlaying) setPlaying(false); else { if (frame >= last) setFrame(0); setPlaying(true); } }}>{isPlaying ? "暫停" : "播放"}</button>
                <button type="button" className="btn" disabled={frame === now && !isPlaying} onClick={() => { setPlaying(false); setFrame(now); }}>回到目前</button>
                <label className="field">播放速度
                  <select className="input" value={delay} onChange={(event) => setDelay(Number(event.target.value))}>
                    {PLAY_DELAYS.map((ms) => <option value={ms} key={ms}>{600 / ms}×</option>)}
                  </select>
                </label>
                <label className="field replay-slider">
                  <span className="label">時間 <output data-testid="map-time">{formatHour(time)}（{phase}）</output></span>
                  <input type="range" min={0} max={last} value={frame} aria-label="地圖時間" aria-valuetext={`${formatHour(time)}，${phase}`}
                    onChange={(e) => { setPlaying(false); setFrame(Number(e.target.value)); }} />
                </label>
              </div>
              <div className="map-find">
                {counties.filter(({ name }) => saved.includes(name)).map(({ name, id }) => <button key={name} type="button" className="btn" onClick={() => goTo(id)}>常用 · {name}</button>)}
                <label className="field">
                  <span className="label">前往縣市</span>
                  <select className="input" value="" onChange={(e) => e.target.value && goTo(e.target.value)}>
                    <option value="">選擇縣市</option>
                    {counties.map(({ name, id }) => <option key={name} value={id}>{name}</option>)}
                  </select>
                </label>
                <button type="button" className="btn" onClick={locate}>使用我的位置</button>
                <p className="small muted map-locate" role="status">{locating}</p>
              </div>
            </ChartFrame>
          </div>
          <div className="map-side">
            {against && <p className="card map-yesterday" data-testid="map-yesterday">{against}</p>}
            <section className="card" aria-labelledby="map-rank-title">
              <h3 id="map-rank-title">此時最高的 5 格</h3>
              <ol className="map-rank">
                {ranked.slice(0, 5).map(({ cell, value }) => (
                  <li key={cellId(cell)}>
                    <button type="button" className="btn" onClick={() => goTo(cellId(cell))}>{cellName(cell)}</button>
                    {layer.key === "aqi" ? <AqiChip value={value} categories={overview.categories} /> : <strong className="num">{show(value)}</strong>}
                  </li>
                ))}
              </ol>
            </section>
            {remote.length > 0 && <section className="card" aria-labelledby="map-remote-title">
              <h3 id="map-remote-title">圖框外的離島</h3>
              <ul className="map-rank">
                {remote.map((cell) => {
                  const value = cell.layers[layer.key][frame] ?? null;
                  return (
                    <li key={cellId(cell)}>
                      <button type="button" className="btn" aria-pressed={chosenIds.includes(cellId(cell))} onClick={() => toggle(cellId(cell))}>{cellName(cell)}</button>
                      {layer.key === "aqi" ? <AqiChip value={value} categories={overview.categories} /> : <strong className="num">{show(value)}</strong>}
                    </li>
                  );
                })}
              </ul>
            </section>}
          </div>
        </div>
      </Chapter>

      <AirDesk map={map}/>
      <details className="card" onToggle={e=>setSplit(e.currentTarget.open)}>
        <summary className="workbench-title">地圖雙時間比較</summary>
        {split&&<><p>左圖跟隨主地圖時間，兩圖使用相同的{layer.label}色階。</p>
        <label>對照時間<select className="input" value={peer} onChange={e=>setPeer(Number(e.target.value))}>{map.times.map((t,i)=><option key={t} value={i}>{formatHour(t)}</option>)}</select></label>
        <div style={{display:"grid",gap:"1rem",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,20rem),1fr))"}}>
        {[frame,peer].map((at,i)=><section key={i}><h3>{formatHour(map.times[at]!)}</h3>
        <GridMap degrees={map.cell_degrees} selected={chosenIds} onSelect={toggle} focus={focus} cells={map.cells.map(cell=>{const value=cell.layers[layer.key][at]??null;return {cell,tone:tone(value),value:show(value),event:false}})}/></section>)}
        </div></>}
      </details>

      <Chapter title="比較所選網格"
        takeaway={<>{chosen.map(cellName).join("；")}。直線是地圖目前的時間，色帶是 CAMS 預報時段。</>}
        howTo={<p>這裡的未來數值是 CAMS 模型自己的預報，和「空品總覽」由本站模型算出的預報不同，兩者可能不一致。</p>}>
        <div className="card">
          <ChartFrame title={`${layer.label}${unit ? `（${unit}）` : ""}，過去 ${now} 小時與未來 ${last - now} 小時`} summary={chosen.map((cell) => `${cellName(cell)} 此時 ${show(cell.layers[layer.key][frame] ?? null)}`).join("、")}
            legend={<Legend series={[...series, { key: "span", label: "CAMS 預報時段", mark: "span" }]} />}
            table={
              <table data-testid="map-compare-table">
                <thead><tr><th scope="col">時間</th>{chosen.map((cell) => <th scope="col" key={cellId(cell)}>{cellName(cell)}</th>)}</tr></thead>
                <tbody>{map.times.map((t, i) => <tr key={t}><th scope="row">{formatHour(t)}</th>{chosen.map((cell) => <td className="num" key={cellId(cell)}>{show(cell.layers[layer.key][i] ?? null)}</td>)}</tr>)}</tbody>
              </table>
            }>
            <MultiLine series={series} labels={map.times.map(formatHour)} format={String} marker={frame} span={[now, last]} yMin={0} />
          </ChartFrame>
          <ScrollRegion label="所選網格各污染物">
            <table>
              <thead><tr><th scope="col">網格</th>{LAYERS.map((item) => <th scope="col" key={item.key}>{item.label}</th>)}<th scope="col">24 小時後 AQI 變化</th><th scope="col">移除</th></tr></thead>
              <tbody>{chosen.map((cell) => {
                const delta = change(cell, "aqi", now, tomorrow);
                return (
                  <tr key={cellId(cell)}>
                    <th scope="row">{cellName(cell)}</th>
                    {LAYERS.map((item) => <td className="num" key={item.key}>{formatNumber(cell.layers[item.key][frame] ?? null, item.digits)}</td>)}
                    <td className="num">{delta === null ? "—" : formatSigned(delta, 0)}</td>
                    <td><button type="button" className="btn" disabled={picked.length === 0} onClick={() => toggle(cellId(cell))} aria-label={`移除 ${cellName(cell)}`}>移除</button></td>
                  </tr>
                );
              })}</tbody>
            </table>
          </ScrollRegion>
          <button type="button" className="btn" onClick={() => downloadText(`taiwan-air-map-${layer.key}.csv`, toCsv(
            ["time", "phase", ...chosen.map(cellName)],
            map.times.map((t, i) => ({ time: t, phase: i > now ? "cams_forecast" : "cams_past", ...Object.fromEntries(chosen.map((cell) => [cellName(cell), cell.layers[layer.key][i]])) })),
          ), "text/csv;charset=utf-8")}>下載比較 CSV</button>
        </div>
      </Chapter>
    </div>
  );
}

export default function MapPage({ route }: { route: MapRoute }) {
  useDocumentTitle("空品地圖");
  const map = useDataset("map.json");
  const overview = useDataset("overview.json");
  const anomalies = useDataset("anomalies.json");
  return (
    <div className="page map-page">
      <Gate<[AirMap, Overview, Anomalies]> states={[map, overview, anomalies]}>
        {(m, o, a) => m.status === "unavailable" || !m.cells.length ? (
          <EmptyState title="這次更新沒有取得地圖網格" asPageTitle>
            <p>其他頁面的資料不受影響，下次更新會重新抓取。可以先看<a href="#/">空品總覽</a>的四個地點。</p>
          </EmptyState>
        ) : <MapView map={m} overview={o} anomalies={a} route={route} />}
      </Gate>
    </div>
  );
}
