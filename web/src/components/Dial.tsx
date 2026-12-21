import "./Dial.css";

/** Half-circle gauge, 0–150: the coloured arc is the AQI now, the dark dot the forecast peak. */
export function Dial({ value, peak, category }: { value: number | null; peak: number | null; category: string }) {
  const R = 86, cx = 100, cy = 102;
  const pt = (v: number) => {
    const a = Math.PI * (1 - Math.min(Math.max(v, 0), 150) / 150);
    return [cx + R * Math.cos(a), cy - R * Math.sin(a)] as const;
  };
  const arc = (to: number) => {
    const [x0, y0] = pt(0), [x1, y1] = pt(to);
    return `M${x0.toFixed(1)} ${y0.toFixed(1)} A${R} ${R} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
  };
  const dot = peak === null ? null : pt(peak);
  return (
    <svg className="dial" viewBox="0 0 200 112" aria-hidden="true" data-category={category}>
      <path className="dial-track" d={arc(150)} />
      {value !== null && value > 0 && <path className="dial-now" d={arc(value)} />}
      {dot && <circle className="dial-peak" cx={dot[0].toFixed(1)} cy={dot[1].toFixed(1)} r="5" />}
    </svg>
  );
}
