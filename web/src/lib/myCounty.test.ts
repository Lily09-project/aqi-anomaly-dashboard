// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setMyCounty, setPlace, useMyCounty, useMyPlaces } from "./myCounty";

const places = () => renderHook(() => useMyPlaces()).result;
beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

it("keeps up to three counties, each once, and closes the gap when one is taken out", () => {
  const list = places();
  act(() => { setPlace(0, "臺北市"); setPlace(1, "桃園市"); setPlace(2, "花蓮縣"); });
  expect(list.current).toEqual(["臺北市", "桃園市", "花蓮縣"]);
  act(() => setPlace(3, "臺南市"));
  expect(list.current).toEqual(["臺北市", "桃園市", "花蓮縣"]);
  // Choosing one that is already kept moves it instead of keeping it twice.
  act(() => setPlace(0, "花蓮縣"));
  expect(list.current).toEqual(["花蓮縣", "桃園市"]);
  act(() => setPlace(0, null));
  expect(list.current).toEqual(["桃園市"]);
  expect(renderHook(() => useMyCounty()).result.current).toBe("桃園市");
  act(() => setMyCounty(null));
  expect(list.current).toEqual([]);
  expect(localStorage).toHaveLength(0);
});

it("still reads the one county saved before there were three, and ignores a damaged list", () => {
  localStorage.setItem("taiwan-air-lab:my-county", "臺中市");
  expect(places().current).toEqual(["臺中市"]);
  localStorage.setItem("taiwan-air-lab:more-counties", "{broken");
  expect(places().current).toEqual(["臺中市"]);
  localStorage.setItem("taiwan-air-lab:more-counties", JSON.stringify(["臺中市", 5, null, "臺南市", "高雄市", "嘉義市"]));
  expect(places().current).toEqual(["臺中市", "臺南市", "高雄市"]);
});

it("follows another tab, and lasts for the visit when the browser refuses to store", () => {
  const list = places();
  localStorage.setItem("taiwan-air-lab:my-county", "臺中市");
  act(() => { window.dispatchEvent(new StorageEvent("storage", { key: "taiwan-air-lab:my-county" })); });
  expect(list.current).toEqual(["臺中市"]);
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("full"); });
  act(() => setPlace(1, "臺南市"));
  expect(list.current).toEqual(["臺中市", "臺南市"]);
});
