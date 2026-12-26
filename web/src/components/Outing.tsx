import { DAY_END, DAY_START, outingTime, type Outing as Result } from "../lib/outing";
import { formatNumber } from "../lib/format";
import { setOuting, type OutingPrefs } from "../lib/outingPrefs";

const AUDIENCE = { sensitive: "敏感族群", general: "一般人" } as const;

export function outingAnswer({ best, within }: Result, prefs: OutingPrefs, threshold: number, hoursLeft: number, nowMs: number): string {
  const span = `${prefs.allDay ? "" : "白天"}連續 ${prefs.hours} 小時`;
  if (hoursLeft === 0) return "這份資料沒有接下來的預報，無法建議時段。";
  if (!best) return prefs.allDay
    ? `接下來 ${hoursLeft} 小時沒有數值完整的${span}，無法建議時段。`
    : `接下來 ${hoursLeft} 小時沒有數值完整的${span}，可以改看全天。`;
  const when = outingTime(best, nowMs);
  return within
    ? `${when} 最適合，AQI 最高約 ${formatNumber(best.peak)}。`
    : `接下來 ${hoursLeft} 小時的${span}都超過 AQI ${threshold}。相對最低的是${when}，最高約 ${formatNumber(best.peak)}。`;
}

function Choice<T extends string | number>({ legend, name, options, value, onChange }: { legend: string; name: string; options: [T, string][]; value: T; onChange: (value: T) => void }) {
  return (
    <fieldset className="segmented">
      <legend>{legend}</legend>
      <div className="segmented-track">
        {options.map(([key, label]) => (
          <label key={key}>
            <input type="radio" name={name} value={key} checked={value === key} onChange={() => onChange(key)} />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** "When should I go out?" for the chosen county, from the hourly AQI drawn right above it. */
export function Outing({ result, prefs, threshold, hoursLeft, nowMs }: { result: Result; prefs: OutingPrefs; threshold: number; hoursLeft: number; nowMs: number }) {
  return (
    <div className="outing">
      <h3>今天幾點適合出門</h3>
      <p className="outing-answer" aria-live="polite" data-testid="outing-answer" data-within={result.within}>{outingAnswer(result, prefs, threshold, hoursLeft, nowMs)}</p>
      <div className="outing-controls">
        <Choice legend="出門多久" name="outing-hours" options={[[1, "1 小時"], [2, "2 小時"], [3, "3 小時"]]} value={prefs.hours} onChange={(hours) => setOuting({ ...prefs, hours })} />
        <Choice legend="誰要出門" name="outing-group" options={[["sensitive", AUDIENCE.sensitive], ["general", AUDIENCE.general]]} value={prefs.group} onChange={(group) => setOuting({ ...prefs, group })} />
        <Choice legend="看哪些時間" name="outing-time" options={[["day", `白天 ${DAY_START}–${DAY_END} 點`], ["all", "全天"]]} value={prefs.allDay ? "all" : "day"} onChange={(time) => setOuting({ ...prefs, allDay: time === "all" })} />
      </div>
      <p className="muted small">挑時段內最高 AQI 最低的連續時段。{AUDIENCE[prefs.group]}以 AQI {threshold} 以下為適合；選擇會記在這個瀏覽器。</p>
    </div>
  );
}
