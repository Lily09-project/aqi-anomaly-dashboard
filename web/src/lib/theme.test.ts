// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import page from "../../index.html?raw";
import boot from "../../public/theme.js?raw";
import { setTheme, THEME_COLOR, THEME_KEY } from "./theme";

const meta = (name: string) => document.querySelector(`meta[name="${name}"]`)?.getAttribute("content");
/** Run the real file the way the browser does: before anything else, on a given address. */
const start = (hash: string) => {
  window.history.replaceState(null, "", hash);
  new Function(boot)();
};

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
  delete document.documentElement.dataset.boot;
  document.head.innerHTML = `<meta name="theme-color" content="${THEME_COLOR.light}"><meta name="color-scheme" content="light">`;
});

describe("theme before the first paint", () => {
  it("stays light without a saved choice and restores a saved dark one", () => {
    start("#/");
    expect(document.documentElement.dataset.theme).toBeUndefined();
    setTheme("dark");
    delete document.documentElement.dataset.theme;
    start("#/");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect([meta("theme-color"), meta("color-scheme")]).toEqual([THEME_COLOR.dark, "dark"]);
    expect(page).toContain(`<meta name="theme-color" content="${THEME_COLOR.light}" />`);
  });

  it("survives blocked storage, both at start and when switching", () => {
    const blocked = () => { throw new DOMException("blocked", "SecurityError"); };
    const read = vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
    const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
    expect(() => start("#/model")).not.toThrow();
    expect(document.documentElement.dataset.boot).toBe("page");
    expect(() => setTheme("dark")).not.toThrow();
    expect(document.documentElement.dataset.theme).toBe("dark");
    read.mockRestore();
    write.mockRestore();
  });

  it("switches back to light by removing the attribute", () => {
    setTheme("dark");
    setTheme("light");
    expect(document.documentElement.hasAttribute("data-theme")).toBe(false);
    expect(localStorage.getItem(THEME_KEY)).toBe("light");
    expect(meta("theme-color")).toBe(THEME_COLOR.light);
  });

  it("asks for the overview's data early on the overview only", () => {
    const early = () => [...document.querySelectorAll<HTMLLinkElement>('link[rel="preload"]')].map((link) => link.getAttribute("href"));
    start("#/accuracy");
    expect(early()).toEqual([]);
    for (const hash of ["#/", "#", "#/?x=1"]) {
      start(hash);
      expect(document.documentElement.dataset.boot, hash).toBe("home");
    }
    expect(early().slice(0, 2)).toEqual(["./data/overview.json", "./data/propagation.json"]);
  });
});
