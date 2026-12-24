import { expect, it } from "vitest";
import { calendarFile, foldLine } from "./calendar";

const start = Date.parse("2026-12-24T23:00:00+08:00");
const event = { key: "臺北+高雄", start, end: start + 2 * 3_600_000, title: "臺北, 高雄; 外出", description: "第一行\n第二行\\", stamp: start - 60_000 };

it("writes UTC times across midnight and escapes text", () => {
  const file = calendarFile(event);
  expect(file).toContain("DTSTART:20261224T150000Z\r\nDTEND:20261224T170000Z\r\n");
  expect(file).toContain("SUMMARY:臺北\\, 高雄\\; 外出\r\n");
  expect(file).toContain("DESCRIPTION:第一行\\n第二行\\\\\r\n");
  expect(file.endsWith("END:VEVENT\r\nEND:VCALENDAR\r\n")).toBe(true);
});

it("folds at 75 octets without splitting a character and unfolds to the original", () => {
  for (const text of ["", "a".repeat(75), "a".repeat(76), "空氣品質🌏".repeat(40)]) {
    const folded = foldLine(text);
    for (const line of folded.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(folded.replaceAll("\r\n ", "")).toBe(text);
  }
});

it("keeps one identity per outing: a later download updates it, another place never replaces it", () => {
  const uid = (change: Partial<typeof event>) => /UID:(.*)\r\nDTSTAMP/.exec(calendarFile({ ...event, ...change }).replaceAll("\r\n ", ""))![1];
  expect(uid({ stamp: start })).toBe(uid({}));
  expect(uid({ key: "臺北+臺中" })).not.toBe(uid({}));
  expect(uid({ end: event.end + 3_600_000 })).not.toBe(uid({}));
});

it("rejects an event that does not end after it starts", () => {
  expect(() => calendarFile({ ...event, end: start })).toThrow();
  expect(() => calendarFile({ ...event, start: Number.NaN })).toThrow();
});
