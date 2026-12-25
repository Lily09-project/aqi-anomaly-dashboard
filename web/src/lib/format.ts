export function formatNumber(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return value.toFixed(digits);
}

export function formatPercent(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${(value * 100).toFixed(digits)}%`;
}

export function formatSigned(value: number, digits = 1): string {
  const fixed = value.toFixed(digits);
  return value > 0 ? `+${fixed}` : fixed === `-${(0).toFixed(digits)}` ? (0).toFixed(digits) : fixed;
}

const TAIWAN_UTC_OFFSET_MS = 8 * 60 * 60 * 1_000;

/**
 * Parse Taiwan-local timestamps, honoring explicit ISO offsets when present.
 * Histories omit the offset; production forecasts may include +08:00.
 */
export function taiwanLocalTimestampMs(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|[+-]\d{2}:\d{2})?$/.exec(value);
  if (!match) return null;
  const [, yearText, monthText, dayText, hourText, minuteText, secondText, fraction, offsetText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText ?? 0);
  const millisecond = Number((fraction ?? "").slice(0, 3).padEnd(3, "0"));
  const localAsUtc = Date.UTC(year, month - 1, day, hour, minute, second, millisecond);
  const check = new Date(localAsUtc);
  if (
    !Number.isFinite(localAsUtc) ||
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    check.getUTCHours() !== hour ||
    check.getUTCMinutes() !== minute ||
    check.getUTCSeconds() !== second ||
    check.getUTCMilliseconds() !== millisecond
  ) {
    return null;
  }
  let offsetMs = TAIWAN_UTC_OFFSET_MS;
  if (offsetText === "Z") {
    offsetMs = 0;
  } else if (offsetText) {
    const offsetHours = Number(offsetText.slice(1, 3));
    const offsetMinutes = Number(offsetText.slice(4, 6));
    if (offsetHours > 23 || offsetMinutes > 59) return null;
    const sign = offsetText.startsWith("+") ? 1 : -1;
    offsetMs = sign * (offsetHours * 60 + offsetMinutes) * 60_000;
  }
  return localAsUtc - offsetMs;
}

/**
 * Exported timestamps use Taiwan clock values, optionally with an explicit +08:00 offset.
 * They are formatted as text so the viewer's own time zone never shifts them.
 */
export function formatHour(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso);
  if (!match) return iso;
  const [, , month, day, hour, minute] = match;
  return `${Number(month)}/${Number(day)} ${hour}:${minute}`;
}

export function formatDay(iso: string): string {
  return iso.slice(0, 10);
}

/** Clock time only ("23:00"). */
export function formatClock(iso: string): string {
  return iso.slice(11, 16) || iso;
}

/** Shift a local timestamp by whole hours, keeping the "YYYY-MM-DDTHH:MM" form. */
export function addHours(iso: string, hours: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso);
  if (!match) return iso;
  const [, y, mo, d, h, mi] = match.map(Number) as [number, number, number, number, number, number];
  const date = new Date(Date.UTC(y, mo - 1, d, h + hours, mi));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}T${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
}

/** Whole hours since a Taiwan-local data timestamp; null when either side is unusable. */
export function hoursSince(iso: string, nowMs: number): number | null {
  const at = taiwanLocalTimestampMs(iso);
  if (at === null || !Number.isFinite(nowMs)) return null;
  return Math.max(0, Math.floor((nowMs - at) / 3_600_000));
}

/** "不到 1 小時前", "約 5 小時前", "約 3 天前". */
export function formatAge(hours: number): string {
  if (hours < 1) return "不到 1 小時前";
  if (hours < 48) return `約 ${hours} 小時前`;
  return `約 ${Math.floor(hours / 24)} 天前`;
}

/**
 * A time span whose end is the moment it finishes (exclusive end), e.g.
 * "11/20 15:00–17:00". The end carries its date when it falls on another day,
 * so a window crossing midnight reads "11/20 21:00–11/21 09:00".
 */
export function formatSpan(startIso: string, endIso: string): string {
  const sameDay = startIso.slice(0, 10) === endIso.slice(0, 10);
  return `${formatHour(startIso)}–${sameDay ? formatClock(endIso) : formatHour(endIso)}`;
}

/** An instant as Taiwan clock time in the exported "YYYY-MM-DDTHH:MM" form. */
export function taiwanLocalIso(ms: number): string {
  const date = new Date(ms + TAIWAN_UTC_OFFSET_MS);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}T${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
}

/** "明天下午": the day relative to now in Taiwan, then the part of the day. */
export function whenPhrase(iso: string, nowMs: number): string {
  const day = (ms: number) => Math.floor((ms + 8 * 3_600_000) / 86_400_000);
  const ms = taiwanLocalTimestampMs(iso);
  if (ms === null) return formatHour(iso);
  const hour = Number(iso.slice(11, 13));
  const part = hour < 5 ? "凌晨" : hour < 11 ? "早上" : hour < 13 ? "中午" : hour < 18 ? "下午" : "晚上";
  return `${["今天", "明天"][day(ms) - day(nowMs)] ?? formatHour(iso).split(" ")[0]}${part}`;
}
