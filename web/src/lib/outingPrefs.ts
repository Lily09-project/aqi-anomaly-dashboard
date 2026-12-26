import { useSyncExternalStore } from "react";

export interface OutingPrefs {
  hours: 1 | 2 | 3;
  group: "sensitive" | "general";
  allDay: boolean;
}

const KEY = "taiwan-air-lab:outing";
export const DEFAULT_OUTING: OutingPrefs = { hours: 2, group: "sensitive", allDay: false };
const listeners = new Set<() => void>();
/** Holds the choice for this visit only while the browser refuses to store it. */
let session: string | null = null;
let cachedRaw: string | null = null;
let cached: OutingPrefs = DEFAULT_OUTING;

/** Anything unreadable falls back field by field, so an old or edited entry never breaks the page. */
export function parseOuting(raw: string | null): OutingPrefs {
  try {
    const value = JSON.parse(raw ?? "null") as Partial<OutingPrefs> | null;
    return {
      hours: value?.hours === 1 || value?.hours === 3 ? value.hours : DEFAULT_OUTING.hours,
      group: value?.group === "general" ? "general" : "sensitive",
      allDay: value?.allDay === true,
    };
  } catch {
    return DEFAULT_OUTING;
  }
}

function read(): OutingPrefs {
  let raw = session;
  try {
    raw = localStorage.getItem(KEY) ?? session;
  } catch {
    // The choice made during this visit still applies.
  }
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cached = parseOuting(raw);
  }
  return cached;
}

export function setOuting(prefs: OutingPrefs): void {
  const raw = JSON.stringify(prefs);
  session = null;
  try {
    localStorage.setItem(KEY, raw);
  } catch {
    session = raw;
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY || event.key === null) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** How long, for whom and at what hours this visitor wants to go out; it stays in this browser. */
export const useOuting = (): OutingPrefs => useSyncExternalStore(subscribe, read);
