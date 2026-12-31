import { ChartZoom } from "./Desk";
import { scaleLinear } from "d3-scale";
import { area, line } from "d3-shape";
import { useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { axisTicks, placeLabels, textWidth } from "../lib/chart-layout";
import { makeProjection, outlinePath } from "../lib/geo";
import "./charts.css";
import { ScrollRegion } from "./ScrollRegion";

/** Fallback width before the container has been measured (and in tests). */
const W = 520;

/**
 * Measure the chart's container so the viewBox matches real pixels: text stays
 * 13px on a wide desktop card and on a phone instead of scaling with the card.
 */
function useChartWidth(initial = W): [RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(initial);
  // Before the first paint, so the chart does not appear at the fallback size and then change height.
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const fit = (measured: number) => {
      const next = Math.round(measured);
      if (next > 0) setWidth(Math.min(Math.max(next, 280), 1200));
    };
    fit(element.clientWidth);
    const observer = new ResizeObserver(([entry]) => fit(entry?.contentRect.width ?? 0));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

/** Every chart pairs its SVG with an equivalent table for screen readers. */
export function ChartFrame({
  title,
  summary,
  table,
  interactive = false,
  legend,
  children,
}: {
  title: string;
  summary: string;
  table: ReactNode;
  /** Shown right under the chart, before the data table, so the key sits next to what it explains. */
  legend?: ReactNode;
  /** Interactive charts contain links, so they are a labelled group rather than one image. */
  interactive?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <figure className="chart-frame" aria-labelledby={`${id}-title`}>
      <figcaption id={`${id}-title`} className="chart-title">
        {title}
      </figcaption>
      <div role={interactive ? "group" : "img"} aria-label={`${title}：${summary}`}>
        {children}
      </div>
      {legend}
      <ChartZoom title={title}>{children}</ChartZoom>
      <details className="data-table">
        <summary>以表格檢視資料</summary>
        <ScrollRegion label={`${title}（資料表）`}>{table}</ScrollRegion>
      </details>
    </figure>
  );
}

export interface MapStation {
  name: string;
  /** Null when the location is unknown; the station is then left off the map. */
  lon: number | null;
  lat: number | null;
  /** Category key, used for the fill colour; null draws an empty marker. */
  category: string | null;
  label: string;
  emphasis?: boolean;
}

export interface MapLink {
  from: string;
  to: string;
  label: string;
}

const MAP_WIDTH = 380;
const MAP_PAD = 76;
/** Rendered sizes in CSS px; the map scales its viewBox, so these are divided by the scale. */
const MAP_LABEL_PX = 12.5;
const MAP_DOT_PX = 5.5;

export function TaiwanMap({
  stations,
  links = [],
  hrefFor,
}: {
  stations: MapStation[];
  links?: MapLink[];
  /** When given, every station becomes a keyboard-reachable link. */
  hrefFor?: (station: string) => string;
}) {
  const projection = makeProjection(MAP_WIDTH);
  const [box, rendered] = useChartWidth(340);
  const markerId = useId().replace(/:/g, "");
  const viewWidth = MAP_WIDTH + 2 * MAP_PAD;
  const viewHeight = projection.height + 16;
  // Keep labels and dots at a readable on-screen size however wide the map renders.
  const k = viewWidth / rendered;
  const fontSize = MAP_LABEL_PX * k;
  const placed = stations.flatMap((s) => (s.lon === null || s.lat === null ? [] : [{ ...s, lon: s.lon, lat: s.lat }]));
  const position = new Map(placed.map((s) => [s.name, projection.project(s.lon, s.lat)]));
  const radius = (s: MapStation) => (s.emphasis ? MAP_DOT_PX + 1.5 : MAP_DOT_PX) * k;
  const labels = placeLabels(
    placed.map((s) => {
      const [x, y] = position.get(s.name) ?? [0, 0];
      return { x, y, label: s.label, r: radius(s) + 2 * k };
    }),
    { x: -MAP_PAD, y: -8, w: viewWidth, h: viewHeight },
    fontSize,
  );
  return (
    <div ref={box} className="map-box">
      <svg
        className="chart taiwan-map"
        viewBox={`${-MAP_PAD} -8 ${viewWidth} ${viewHeight}`}
        preserveAspectRatio="xMidYMid meet"
        aria-hidden={hrefFor ? undefined : "true"}
        style={{ fontSize: `${fontSize.toFixed(2)}px` }}
      >
        <defs>
          <marker id={`arrow-${markerId}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" className="map-arrow-head" />
          </marker>
          <linearGradient id={`land-${markerId}`} x1="0" y1="0" x2="0.4" y2="1">
            <stop offset="0" className="map-land-top" />
            <stop offset="1" className="map-land-bottom" />
          </linearGradient>
        </defs>
        <path className="map-land" d={outlinePath(projection)} style={{ fill: `url(#land-${markerId})` }} aria-hidden="true" />
        {links.map((link) => {
          const a = position.get(link.from);
          const b = position.get(link.to);
          if (!a || !b) return null;
          const [x1, y1] = a;
          const [x2, y2] = b;
          const length = Math.hypot(x2 - x1, y2 - y1) || 1;
          // Stop short of the marker and bow the arrow so parallel links stay readable.
          const ux = (x2 - x1) / length;
          const uy = (y2 - y1) / length;
          const inset = (MAP_DOT_PX + 4) * k;
          const sx = x1 + ux * inset;
          const sy = y1 + uy * inset;
          const ex = x2 - ux * (inset + k);
          const ey = y2 - uy * (inset + k);
          const cx = (sx + ex) / 2 - uy * length * 0.18;
          const cy = (sy + ey) / 2 + ux * length * 0.18;
          return (
            <g key={`${link.from}-${link.to}`} className="map-link" aria-hidden="true">
              <path d={`M${sx},${sy} Q${cx},${cy} ${ex},${ey}`} markerEnd={`url(#arrow-${markerId})`} />
              <text x={cx} y={cy} textAnchor="middle" dy="0.35em" className="map-link-label">
                {link.label}
              </text>
            </g>
          );
        })}
        {placed.map((s, index) => {
          const [x, y] = position.get(s.name) ?? [0, 0];
          const label = labels[index] ?? { x: x + radius(s) + 4 * k, y, anchor: "start" as const };
          const r = radius(s);
          const marker = (
            <>
              <circle cx={x} cy={y} r={r * 2} className="map-halo" data-category={s.category ?? "none"} />
              <circle cx={x} cy={y} r={r} className="map-dot" data-category={s.category ?? "none"} />
              {/* An invisible larger target keeps touch hits at least 24px. */}
              <circle cx={x} cy={y} r={Math.max(12 * k, r * 2)} className="map-hit" />
              <text x={label.x} y={label.y} textAnchor={label.anchor} className="map-label">
                {s.label}
              </text>
            </>
          );
          const className = s.emphasis ? "map-station is-emphasis" : "map-station";
          return hrefFor ? (
            <a key={s.name} href={hrefFor(s.name)} className={className} aria-label={`${s.name}：${s.label}`}>
              {marker}
            </a>
          ) : (
            <g key={s.name} className={className}>
              {marker}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export interface BandPoint {
  label: string;
  p10: number;
  p50: number;
  p90: number;
}

/** Observed history followed by the P10–P90 forecast band, with a threshold and a highlighted window. */
export function ForecastBand({
  history,
  forecast,
  threshold,
  window,
  peak,
  height = 240,
}: {
  history: { label: string; value: number | null }[];
  forecast: BandPoint[];
  threshold?: number;
  window?: { start: number; hours: number } | null;
  /** Index into `forecast` of the hour to mark with its value. */
  peak?: number;
  height?: number;
}) {
  const [box, width] = useChartWidth();
  const left = 40;
  const right = width - 12;
  const total = history.length + forecast.length;
  const values = [
    ...history.flatMap((h) => (h.value === null ? [] : [h.value])),
    ...forecast.flatMap((f) => [f.p10, f.p90]),
    ...(threshold === undefined ? [] : [threshold]),
  ];
  const max = Math.max(...values, 60);
  const x = scaleLinear().domain([0, Math.max(total - 1, 1)]).range([left, right]);
  const y = scaleLinear().domain([0, max * 1.08]).range([height - 26, 10]).nice();
  const historyPath = line<{ value: number | null }>()
    .defined((d) => d.value !== null)
    .x((_, i) => x(i))
    .y((d) => y(d.value ?? 0))(history);
  const offset = history.length;
  const bandPath = area<BandPoint>()
    .x((_, i) => x(offset + i))
    .y0((d) => y(d.p10))
    .y1((d) => y(d.p90))(forecast);
  const medianPath = line<BandPoint>()
    .x((_, i) => x(offset + i))
    .y((d) => y(d.p50))(forecast);
  const p10Path = line<BandPoint>()
    .x((_, i) => x(offset + i))
    .y((d) => y(d.p10))(forecast);
  const p90Path = line<BandPoint>()
    .x((_, i) => x(offset + i))
    .y((d) => y(d.p90))(forecast);
  const labels = [...history.map((h) => h.label), ...forecast.map((f) => f.label)];
  const ticks = axisTicks(labels, x, 0, width);
  const base = height - 26;
  const top = peak === undefined ? undefined : forecast[peak];
  const nowX = x(offset - 0.5);
  // Left of the line when the marked hour sits right after it, so the two labels never overlap.
  const nowLeft = peak !== undefined && x(offset + peak) - nowX < 80;
  const nowLabel = { x: nowLeft ? nowX - 6 : nowX + 6, y: 16, w: textWidth("預報開始", 12) };
  // The threshold label sits above its line at the right edge, or below it when it would hit "預報開始".
  const thresholdText = threshold === undefined ? "" : `門檻 ${threshold}`;
  const thresholdY = threshold === undefined ? 0 : y(threshold);
  const thresholdW = textWidth(thresholdText, 12);
  const thresholdBelow =
    threshold !== undefined && Math.abs(thresholdY - 6 - nowLabel.y) < 16 && right - thresholdW < nowLabel.x + nowLabel.w + 8;
  return (
    <div ref={box} className="chart-box">
      <svg className="chart forecast-band" viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        <rect className="forecast-zone" x={nowX} y={6} width={Math.max(right - nowX, 0)} height={base - 6} />
        {y.ticks(4).map((t) => (
          <g key={t}>
            <line className={t === 0 ? "axis-line" : "grid-line"} x1={left} x2={right} y1={Math.round(y(t)) + 0.5} y2={Math.round(y(t)) + 0.5} />
            <text x={left - 8} y={y(t)} dy="0.35em" textAnchor="end" className="axis-label">
              {t}
            </text>
          </g>
        ))}
        {window && (
          <rect
            className="best-window"
            x={x(offset + window.start) - 4}
            width={Math.max(x(offset + window.start + window.hours - 1) - x(offset + window.start) + 8, 8)}
            y={10}
            height={height - 36}
            rx={6}
          />
        )}
        <path className="band" d={bandPath ?? ""} />
        <path className="band-edge" d={p10Path ?? ""} />
        <path className="band-edge" d={p90Path ?? ""} />
        <line className="now-line" x1={nowX} x2={nowX} y1={6} y2={base} />
        <text x={nowLabel.x} y={nowLabel.y} textAnchor={nowLeft ? "end" : "start"} className="now-label">
          預報開始
        </text>
        {threshold !== undefined && (
          <g>
            <line className="threshold-line" x1={left} x2={right} y1={Math.round(thresholdY) + 0.5} y2={Math.round(thresholdY) + 0.5} />
            <text x={right} y={thresholdBelow ? thresholdY + 15 : thresholdY - 6} textAnchor="end" className="threshold-label">
              {thresholdText}
            </text>
          </g>
        )}
        <path className="history-line" d={historyPath ?? ""} />
        <path className="median-line" d={medianPath ?? ""} />
        {top && peak !== undefined && (
          <g>
            <circle className="peak-dot" cx={x(offset + peak)} cy={y(top.p50)} r={5} />
            <text className="peak-label" x={x(offset + peak)} y={y(top.p50) - 12} textAnchor="middle">{Math.round(top.p50)}</text>
          </g>
        )}
        {ticks.map((t) => (
          <g key={t.i}>
            <line className="tick-mark" x1={Math.round(x(t.i)) + 0.5} x2={Math.round(x(t.i)) + 0.5} y1={base} y2={base + 4} />
            <text x={x(t.i)} y={height - 6} textAnchor={t.anchor} className="axis-label">
              {t.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export interface Series {
  key: string;
  label: string;
  values: (number | null)[];
  /** 1–4 picks the colour and dash pattern, so series never rely on colour alone. */
  tone: 1 | 2 | 3 | 4;
  /** A thinner stroke for secondary lines, such as an upper bound next to its median. */
  thin?: boolean;
}

export function MultiLine({
  series,
  labels,
  format = (v) => String(v),
  marker,
  span,
  windows = [],
  reference,
  height = 220,
  yMin,
}: {
  series: Series[];
  labels: string[];
  format?: (v: number) => string;
  marker?: number;
  span?: [number, number];
  /** Highlighted runs of points, as [first, last] indexes, drawn like the station page's best window. */
  windows?: [number, number][];
  reference?: { value: number; label: string };
  height?: number;
  yMin?: number;
}) {
  const [box, width] = useChartWidth();
  const left = 44;
  const right = width - 12;
  const values = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  if (reference) values.push(reference.value);
  const lo = yMin ?? Math.min(...values, 0);
  const hi = Math.max(...values, lo + 1);
  const x = scaleLinear().domain([0, Math.max(labels.length - 1, 1)]).range([left, right]);
  const y = scaleLinear().domain([lo, hi + (hi - lo) * 0.08]).range([height - 26, 10]).nice();
  const ticks = axisTicks(labels, x, 0, width);
  const base = height - 26;
  const [bottom] = y.domain();
  return (
    <div ref={box} className="chart-box">
      <svg className="chart multi-line" viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        {y.ticks(4).map((t) => (
          <g key={t}>
            <line className={t === bottom ? "axis-line" : "grid-line"} x1={left} x2={right} y1={Math.round(y(t)) + 0.5} y2={Math.round(y(t)) + 0.5} />
            <text x={left - 8} y={y(t)} dy="0.35em" textAnchor="end" className="axis-label">
              {format(t)}
            </text>
          </g>
        ))}
        {span && <rect className="span" x={x(span[0])} width={Math.max(x(span[1]) - x(span[0]), 3)} y={10} height={height - 36} rx={3} />}
        {windows.map(([first, last]) => {
          // Pad by half an hour on each side so a single qualifying hour is still a visible band.
          const half = labels.length > 1 ? (x(1) - x(0)) / 2 : 4;
          const x0 = Math.max(x(first) - half, left);
          const x1 = Math.min(x(last) + half, right);
          return <rect key={first} className="best-window" x={x0} width={Math.max(x1 - x0, 3)} y={10} height={height - 36} rx={4} />;
        })}
        {reference && (
          <g>
            <line className="threshold-line" x1={left} x2={right} y1={Math.round(y(reference.value)) + 0.5} y2={Math.round(y(reference.value)) + 0.5} />
            <text x={right} y={y(reference.value) - 6} textAnchor="end" className="threshold-label">
              {reference.label}
            </text>
          </g>
        )}
        {series.map((s) => (
          <path
            key={s.key}
            className={`series series-${s.tone}${s.thin ? " is-thin" : ""}`}
            d={
              line<number | null>()
                .defined((v) => v !== null)
                .x((_, i) => x(i))
                .y((v) => y(v ?? 0))(s.values) ?? ""
            }
          />
        ))}
        {marker !== undefined && <line className="now-line" x1={x(marker)} x2={x(marker)} y1={6} y2={base} />}
        {ticks.map((t) => (
          <g key={t.i}>
            <line className="tick-mark" x1={Math.round(x(t.i)) + 0.5} x2={Math.round(x(t.i)) + 0.5} y1={base} y2={base + 4} />
            <text x={x(t.i)} y={height - 6} textAnchor={t.anchor} className="axis-label">
              {t.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

/** Non-line marks a chart can use; each legend swatch reuses the chart's own styling. */
export type LegendMark = "history" | "median" | "band" | "threshold" | "window" | "span";

export interface LegendItem {
  key: string;
  label: string;
  tone?: Series["tone"];
  thin?: boolean;
  mark?: LegendMark;
}

function LegendSwatch({ item }: { item: LegendItem }) {
  if (item.mark === "band" || item.mark === "window" || item.mark === "span")
    return <rect x="1" y="1" width="26" height="10" rx="2" className={`legend-${item.mark}`} />;
  if (item.mark) return <line x1="1" x2="27" y1="6" y2="6" className={`legend-${item.mark}`} />;
  return <line x1="1" x2="27" y1="6" y2="6" className={`series series-${item.tone ?? 1}${item.thin ? " is-thin" : ""}`} />;
}

export function Legend({ series }: { series: LegendItem[] }) {
  return (
    <ul className="legend">
      {series.map((s) => (
        <li key={s.key}>
          <svg width="28" height="12" aria-hidden="true">
            <LegendSwatch item={s} />
          </svg>
          {s.label}
        </li>
      ))}
    </ul>
  );
}

/**
 * One strip per station, ordered from upwind to downwind. A plume shows up as
 * a ridge that moves right row by row; the cursor marks the replay frame.
 */
export function ArrivalStrips({
  rows,
  labels,
  frame,
  rowHeight = 34,
}: {
  rows: { key: string; label: string; values: (number | null)[]; peak: number | null }[];
  labels: string[];
  frame: number;
  rowHeight?: number;
}) {
  const [box, width] = useChartWidth();
  const left = 92;
  const right = width - 12;
  const all = rows.flatMap((r) => r.values.filter((v): v is number => v !== null));
  const max = Math.max(...all, 1);
  const x = scaleLinear().domain([0, Math.max(labels.length - 1, 1)]).range([left, right]);
  const height = rows.length * rowHeight + 24;
  return (
    <div ref={box} className="chart-box">
      <svg className="chart arrival-strips" viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        {rows.map((r, row) => {
          const base = (row + 1) * rowHeight;
          const y = scaleLinear().domain([0, max]).range([base, base - rowHeight * 0.92]);
          const path = area<number | null>()
            .defined((v) => v !== null)
            .x((_, i) => x(i))
            .y0(base)
            .y1((v) => y(v ?? 0))(r.values);
          return (
            <g key={r.key}>
              <line className="axis-line" x1={left} x2={right} y1={base + 0.5} y2={base + 0.5} />
              <path className="strip" d={path ?? ""} />
              <path className="strip-edge" d={line<number | null>().defined((v) => v !== null).x((_, i) => x(i)).y((v) => y(v ?? 0))(r.values) ?? ""} />
              {r.peak !== null && <circle className="strip-peak" cx={x(r.peak)} cy={y(r.values[r.peak] ?? 0)} r={3.5} />}
              <text x={left - 8} y={base - 6} textAnchor="end" className="row-label">
                {r.label}
              </text>
            </g>
          );
        })}
        <line className="now-line" x1={x(frame)} x2={x(frame)} y1={4} y2={height - 22} />
        {axisTicks(labels, x, left, width).map((t) => (
          <g key={t.i}>
            <line className="tick-mark" x1={Math.round(x(t.i)) + 0.5} x2={Math.round(x(t.i)) + 0.5} y1={height - 24} y2={height - 20} />
            <text x={x(t.i)} y={height - 6} textAnchor={t.anchor} className="axis-label">
              {t.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export function DivergingBars({
  rows,
  format,
  height = 30,
}: {
  rows: { key: string; label: string; value: number }[];
  format: (v: number) => string;
  height?: number;
}) {
  const [box, width] = useChartWidth();
  const labelWidth = 104;
  const extent = Math.max(...rows.map((r) => Math.abs(r.value)), 1);
  const x = scaleLinear().domain([-extent, extent]).range([labelWidth + 44, width - 48]);
  const total = rows.length * height + 8;
  return (
    <div ref={box} className="chart-box">
      <svg className="chart diverging" viewBox={`0 0 ${width} ${total}`} aria-hidden="true">
        <line className="zero" x1={x(0)} x2={x(0)} y1={0} y2={total} />
        {rows.map((r, i) => {
          const y = i * height + 4;
          const start = Math.min(x(0), x(r.value));
          return (
            <g key={r.key}>
              <text x={0} y={y + height / 2} className="row-label">
                {r.label}
              </text>
              <rect className={r.value >= 0 ? "pos" : "neg"} x={start} y={y + 4} width={Math.abs(x(r.value) - x(0))} height={height - 12} rx={3} />
              <text x={r.value >= 0 ? x(r.value) + 6 : x(r.value) - 6} y={y + height / 2} textAnchor={r.value >= 0 ? "start" : "end"} className="value-label">
                {format(r.value)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
