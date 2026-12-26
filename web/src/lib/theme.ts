import { useSyncExternalStore } from "react";

export type Theme = "light" | "dark";

export const THEME_KEY = "aqi:theme";
/** Browser toolbar colour per theme; the light one is also the default in index.html. */
export const THEME_COLOR: Record<Theme, string> = { light: "#c4dcf3", dark: "#0e1a2b" };
const listeners = new Set<() => void>();

/** public/theme.js set the attribute before the first paint; it stays the single source of truth. */
const current = (): Theme => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");

function apply(theme: Theme): void {
  if (theme === "dark") document.documentElement.dataset.theme = "dark";
  else delete document.documentElement.dataset.theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLOR[theme]);
  document.querySelector('meta[name="color-scheme"]')?.setAttribute("content", theme);
  listeners.forEach((listener) => listener());
}

export function setTheme(theme: Theme): void {
  apply(theme);
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // The choice still applies to this visit.
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Another tab changed or cleared the choice.
  const onStorage = (event: StorageEvent) => {
    if (event.key === THEME_KEY || event.key === null) apply(event.newValue === "dark" ? "dark" : "light");
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export const useTheme = (): Theme => useSyncExternalStore(subscribe, current, () => "light");
