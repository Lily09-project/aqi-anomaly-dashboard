import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { cellId, cellName, clampView, HOME_VIEW, inFrame, MAP_FRAME, MAX_ZOOM, zoomAt, type View } from "../lib/airMap";
import { makeProjection, outlinePath } from "../lib/geo";
import type { MapCell } from "../lib/types";
import "./GridMap.css";

const WIDTH = 400;

export interface GridCell {
  cell: MapCell;
  /** AQI category key, or "step-0" to "step-4" for concentrations. */
  tone: string;
  value: string;
  event: boolean;
}

/**
 * CAMS cells at their true position and size. Cells are never blended into a smooth surface:
 * one colour per cell is all the source model resolves.
 */
export function GridMap({ cells, degrees, selected, onSelect, focus }: {
  cells: GridCell[];
  degrees: number;
  selected: string[];
  onSelect: (id: string) => void;
  /** Centre on this cell when it changes, for the county shortcut. */
  focus: { id: string; at: number } | null;
}) {
  const projection = useMemo(() => makeProjection(WIDTH, MAP_FRAME), []);
  const height = projection.height;
  const [view, setView] = useState<View>(HOME_VIEW);
  const box = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const dragged = useRef(false);
  const visible = cells.filter(({ cell }) => inFrame(cell));

  const [handledFocus, setHandledFocus] = useState<number | null>(null);
  if (focus && focus.at !== handledFocus) {
    setHandledFocus(focus.at);
    const target = visible.find(({ cell }) => cellId(cell) === focus.id);
    if (target) {
      const [x, y] = projection.project(target.cell.longitude, target.cell.latitude);
      const k = Math.max(view.k, 2.5);
      setView(clampView({ k, x: x - WIDTH / k / 2, y: y - height / k / 2 }, WIDTH, height));
    }
  }

  // React attaches wheel listeners as passive, so zooming with Ctrl + wheel needs its own listener.
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      const px = (event.clientX - rect.left) / rect.width, py = (event.clientY - rect.top) / rect.height;
      setView((v) => zoomAt(v, Math.exp(-event.deltaY / 300), px, py, WIDTH, height));
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [height]);

  const onPointerDown = (event: PointerEvent) => {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size === 0) dragged.current = false;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
  };
  const onPointerMove = (event: PointerEvent) => {
    // A mouse button released outside the frame before the drag was captured sends no pointerup here.
    if (event.pointerType === "mouse" && event.buttons === 0) { release(event); return; }
    const previous = pointers.current.get(event.pointerId);
    const rect = box.current?.getBoundingClientRect();
    if (!previous || !rect) return;
    const before = [...pointers.current.values()];
    const next = { x: event.clientX, y: event.clientY };
    if (Math.hypot(next.x - previous.x, next.y - previous.y) < 3 && !dragged.current) return;
    dragged.current = true;
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, next);
    if (before.length === 2) {
      const after = [...pointers.current.values()];
      const spread = (p: typeof before) => Math.hypot(p[0]!.x - p[1]!.x, p[0]!.y - p[1]!.y);
      const px = ((after[0]!.x + after[1]!.x) / 2 - rect.left) / rect.width;
      const py = ((after[0]!.y + after[1]!.y) / 2 - rect.top) / rect.height;
      const factor = spread(after) / Math.max(spread(before), 1);
      setView((v) => zoomAt(v, factor, px, py, WIDTH, height));
    } else {
      const dx = (next.x - previous.x) / rect.width, dy = (next.y - previous.y) / rect.height;
      setView((v) => clampView({ k: v.k, x: v.x - (dx * WIDTH) / v.k, y: v.y - (dy * height) / v.k }, WIDTH, height));
    }
  };
  const release = (event: PointerEvent) => pointers.current.delete(event.pointerId);

  const zoom = (factor: number) => setView((v) => zoomAt(v, factor, 0.5, 0.5, WIDTH, height));
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const step = 0.2;
    const pan: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const move = pan[event.key];
    if (move) {
      if (view.k === 1) return;
      setView((v) => clampView({ k: v.k, x: v.x + (move[0] * WIDTH) / v.k, y: v.y + (move[1] * height) / v.k }, WIDTH, height));
    } else if (event.key === "+" || event.key === "=") zoom(1.5);
    else if (event.key === "-") zoom(1 / 1.5);
    else if (event.key === "0") setView(HOME_VIEW);
    else return;
    event.preventDefault();
  };

  const size = (cell: MapCell) => {
    const [x0, y0] = projection.project(cell.longitude - degrees / 2, cell.latitude + degrees / 2);
    const [x1, y1] = projection.project(cell.longitude + degrees / 2, cell.latitude - degrees / 2);
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  };

  return (
    <div className="grid-map">
      <div className="grid-map-tools" role="group" aria-label="地圖縮放">
        <button type="button" className="btn" onClick={() => zoom(1.5)} disabled={view.k >= MAX_ZOOM} aria-label="放大地圖"><span aria-hidden="true">＋</span></button>
        <button type="button" className="btn" onClick={() => zoom(1 / 1.5)} disabled={view.k <= 1} aria-label="縮小地圖"><span aria-hidden="true">－</span></button>
        <button type="button" className="btn" onClick={() => setView(HOME_VIEW)} disabled={view.k === 1}>重設</button>
        <output className="muted small" data-testid="map-zoom">{view.k.toFixed(1)} 倍</output>
      </div>
      <div
        ref={box} className="grid-map-frame" data-zoomed={view.k > 1 || undefined}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}
        onKeyDown={onKeyDown}
        onClickCapture={(event) => { if (dragged.current) { event.stopPropagation(); event.preventDefault(); dragged.current = false; } }}
      >
        <svg viewBox={`${view.x} ${view.y} ${WIDTH / view.k} ${height / view.k}`} role="group" aria-label="臺灣 CAMS 網格地圖。加號、減號縮放，放大後用方向鍵移動，0 重設。">
          <path className="grid-land" d={outlinePath(projection)} aria-hidden="true" />
          {visible.map(({ cell, tone, value, event }) => {
            const { x, y, w, h } = size(cell);
            const id = cellId(cell);
            return (
              <g key={id} role="button" tabIndex={0} aria-pressed={selected.includes(id)} className="grid-cell" data-cell={id}
                data-category={tone.startsWith("step") ? undefined : tone} data-step={tone.startsWith("step") ? tone.slice(5) : undefined}
                aria-label={`${cellName(cell)}：${value}${event ? "，此時有異常事件" : ""}`}
                onClick={() => onSelect(id)}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(id); } }}>
                <rect x={x} y={y} width={w} height={h} />
                <text x={x + w / 2} y={y + h / 2} dy="0.35em" textAnchor="middle" aria-hidden="true">{value}</text>
                {event && <path className="grid-event" d={`M${x + w - 9},${y + 4} l6,10 h-12 z`} aria-hidden="true" />}
              </g>
            );
          })}
          <path className="grid-coast" d={outlinePath(projection)} aria-hidden="true" />
        </svg>
      </div>
    </div>
  );
}
