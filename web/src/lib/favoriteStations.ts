import { useSyncExternalStore } from "react";

const KEY = "taiwan-air-lab:favorite-stations";
const listeners = new Set<() => void>();

function readRaw(): string {
  try {
    return localStorage.getItem(KEY) ?? "[]";
  } catch {
    return "[]";
  }
}

function parse(raw: string): string[] {
  try {
    const values: unknown = JSON.parse(raw);
    return Array.isArray(values) ? [...new Set(values.filter((value): value is string => typeof value === "string"))] : [];
  } catch {
    return [];
  }
}

export function readFavoriteStations(): string[] {
  return parse(readRaw());
}

export function setFavoriteStation(station: string, favorite: boolean): boolean {
  try {
    const names = new Set(readFavoriteStations());
    if (favorite) names.add(station);
    else names.delete(station);
    localStorage.setItem(KEY, JSON.stringify([...names]));
  } catch {
    return false;
  }
  listeners.forEach((listener) => listener());
  return true;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Another tab changing the list fires "storage" here, so every open page stays in step.
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY || event.key === null) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

let cachedRaw: string | undefined;
let cachedNames: string[] = [];

/** Saved favourite locations, kept current across this page and other tabs. */
export function useFavoriteStations(): string[] {
  return useSyncExternalStore(subscribe, () => {
    const raw = readRaw();
    if (raw !== cachedRaw) {
      cachedRaw = raw;
      cachedNames = parse(raw);
    }
    return cachedNames;
  });
}
