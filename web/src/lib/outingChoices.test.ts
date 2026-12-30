import { expect, it } from "vitest";
import { outingChoices } from "./outing";
it("ranks disjoint complete daytime windows, rejects gaps, missing values and peaks over the limit", () => {
  const hours = [9,8,8,null,7,7,9,10,11,12].map((value,i) => ({value,t:"2026-01-01T"+String(i+6).padStart(2,"0")+":00"}));
  expect(outingChoices(hours,2,10).map(w=>w.peak)).toEqual([7,8,10]);
  expect(outingChoices(hours,2,6)).toEqual([]);
  expect(outingChoices([hours[0]!,hours[2]!],2,10)).toEqual([]);
});
