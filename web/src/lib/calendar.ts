/** One-event iCalendar file (RFC 5545) that phone and desktop calendars can import. */
export interface CalendarEvent {
  /** What the event is about, such as its places. With the times it names the event, so a new download updates the old one. */
  key: string;
  start: number;
  end: number;
  title: string;
  description: string;
  /** Creation time, epoch ms. */
  stamp: number;
}

const utc = (time: number) => new Date(time).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const escapeText = (text: string) => text.replace(/[\\;,]/g, "\\$&").replace(/\r\n|\r|\n/g, "\\n");

/** Content lines may hold 75 octets; continuation lines start with a space. Never splits a character. */
export function foldLine(line: string): string {
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let current = "", size = 0;
  for (const char of line) {
    const width = encoder.encode(char).length;
    if (size + width > 75) {
      parts.push(current);
      current = " ";
      size = 1;
    }
    current += char;
    size += width;
  }
  return [...parts, current].join("\r\n");
}

export function calendarFile({ key, start, end, title, description, stamp }: CalendarEvent): string {
  if (![start, end, stamp].every(Number.isFinite) || end <= start) throw new Error("Calendar event needs a start before its end.");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Taiwan Air Lab//Planner//ZH",
    "BEGIN:VEVENT",
    `UID:${utc(start)}-${utc(end)}-${encodeURIComponent(key)}@taiwan-air-lab`,
    `DTSTAMP:${utc(stamp)}`,
    `DTSTART:${utc(start)}`,
    `DTEND:${utc(end)}`,
    `SUMMARY:${escapeText(title)}`,
    `DESCRIPTION:${escapeText(description)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].map(foldLine).join("\r\n") + "\r\n";
}
