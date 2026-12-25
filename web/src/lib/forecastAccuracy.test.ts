import { describe, expect, it } from "vitest";
import { accuracyHeadline, latestExample, scoreForecasts } from "./forecastAccuracy";
import { taiwanLocalTimestampMs } from "./format";
import { forecastHistory } from "./fixtures/forecastHistory";

const at = (iso: string) => taiwanLocalTimestampMs(iso)!;
const LATER = at("2027-06-01T00:00");

describe("scoreForecasts", () => {
  it("scores only hours that have passed and that the source reported", () => {
    const history = forecastHistory({ count: 1, start: "2026-12-25T06:00", truth: () => 60, forecast: () => 70 });
    delete history.later_values["甲"]!["2026-12-25T08:00"];
    // 10:30 local: 07:00–10:00 have passed, 08:00 was never reported.
    const result = scoreForecasts(history, at("2026-12-25T10:30"));
    expect(result.total).toMatchObject({ pairs: 3, mae: 10, coverage: 1 });
    expect(result).toMatchObject({ saved: 1, checked: 1, days: 1, ready: false });
    expect(result.leads.map((lead) => lead.pairs)).toEqual([3, 0, 0]);
    expect(result.leads[1]).toMatchObject({ mae: null, coverage: null, persistenceMae: null });
  });

  it("splits by lead time and counts values outside the published range", () => {
    // The range is ±15 around the forecast; the error grows by one AQI per hour ahead.
    const history = forecastHistory({ count: 1, start: "2026-12-25T06:00", truth: (h) => 60 + h, forecast: () => 60 });
    const { leads, total } = scoreForecasts(history, LATER);
    expect(leads.map((lead) => lead.mae)).toEqual([3.5, 9.5, 18.5]);
    expect(leads.map((lead) => lead.coverage)).toEqual([1, 1, 3 / 12]);
    expect(total).toMatchObject({ pairs: 24, mae: 12.5 });
  });

  it("compares with 'nothing changes' only on hours where the starting value is known", () => {
    const history = forecastHistory({ count: 2, start: "2026-12-25T06:00", stepHours: 6, truth: (h) => 60 + h, forecast: (lead, origin) => 60 + origin + lead });
    const { total } = scoreForecasts(history, LATER);
    expect(total.pairs).toBe(48);
    // Only the second forecast starts at an hour the first one covered.
    expect(total).toMatchObject({ compared: 24, comparedMae: 0, persistenceMae: 12.5 });
  });

  it("reports nothing, rather than zero, when no hour can be checked yet", () => {
    const history = forecastHistory({ count: 1, start: "2026-12-25T06:00", truth: () => 60, forecast: () => 60 });
    const result = scoreForecasts(history, at("2026-12-25T06:30"));
    expect(result).toMatchObject({ saved: 1, checked: 0, days: 0, total: { pairs: 0, mae: null, coverage: null }, stations: [] });
    expect(accuracyHeadline(result)).toBe("還在累積，目前 1 份、0 筆可對照，還不能下結論");
  });
});

describe("accuracyHeadline", () => {
  const history = (count: number, stepHours: number, forecast: (lead: number, origin: number) => number) =>
    scoreForecasts(forecastHistory({ count, stepHours, start: "2026-12-25T06:00", truth: (h) => 60 + (h % 24), forecast }), LATER);

  it("needs both 28 forecasts and 7 days before it concludes anything", () => {
    expect(accuracyHeadline(history(27, 6, () => 60))).toMatch(/^還在累積，目前 27 份、\d+ 筆可對照，還不能下結論$/);
    // 28 forecasts within three days are still one weather situation.
    expect(history(28, 2, () => 60)).toMatchObject({ checked: 28, days: 3, ready: false });
    expect(history(28, 6, () => 60)).toMatchObject({ checked: 28, days: 8, ready: true });
  });

  it("states which lead times beat 'nothing changes'", () => {
    const truth = (h: number) => 60 + (h % 24);
    expect(accuracyHeadline(history(30, 6, (lead, origin) => truth(origin + lead)))).toBe("預報比「維持現狀」準，24 小時內都是");
    expect(accuracyHeadline(history(30, 6, () => 400))).toBe("預報沒有比「維持現狀」準");
    expect(accuracyHeadline(history(30, 6, (lead, origin) => (lead <= 12 ? truth(origin + lead) : 400)))).toBe("提前 1–6 小時、7–12 小時比「維持現狀」準，13–24 小時沒有");
  });

  it("does not claim all 24 hours when some lead times have nothing to compare with", () => {
    const truth = (h: number) => 60 + (h % 24);
    const partly = (forecast: (lead: number, origin: number) => number) => {
      const result = history(30, 6, forecast);
      return accuracyHeadline({ ...result, leads: result.leads.map((lead, i) => (i === 2 ? { ...lead, compared: 0, comparedMae: null, persistenceMae: null } : lead)) });
    };
    expect(partly((lead, origin) => truth(origin + lead))).toBe("提前 1–6 小時、7–12 小時比「維持現狀」準");
    expect(partly(() => 400)).toBe("提前 1–6 小時、7–12 小時的預報沒有比「維持現狀」準");
  });
});

describe("latestExample", () => {
  it("shows the newest of the forecasts with the most checkable hours", () => {
    const history = forecastHistory({ count: 6, stepHours: 6, start: "2026-12-25T06:00", truth: () => 60, forecast: () => 60 });
    const now = at("2026-12-26T18:30");
    // 12/25 18:00 is the newest forecast whose 24 hours are all over.
    const example = latestExample(history, "甲", now)!;
    expect(example.origin).toBe("2026-12-25T18:00");
    expect(example.later.every((value) => value === 60)).toBe(true);
    expect(latestExample(history, "不存在", now)).toBeNull();
    expect(latestExample(history, "甲", at("2026-12-25T06:10"))).toBeNull();
  });
});
