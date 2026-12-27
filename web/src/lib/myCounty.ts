import { useMemo, useSyncExternalStore } from "react";

/** The first place keeps the key it has always had, so choices made before there were three are still here. */
const FIRST_KEY = "taiwan-air-lab:my-county";
const MORE_KEY = "taiwan-air-lab:more-counties";
export const MAX_PLACES = 3;
const listeners = new Set<() => void>();
/** Holds the choice for this visit only while the browser refuses to store it. */
let session: string[] | null = null;

const tidy = (names: readonly unknown[]) => [...new Set(names.filter((name): name is string => typeof name === "string" && name !== ""))].slice(0, MAX_PLACES);

function read(): string {
  if (session) return JSON.stringify(session);
  let first: string | null = null, more: unknown = [];
  try {
    first = localStorage.getItem(FIRST_KEY);
    more = JSON.parse(localStorage.getItem(MORE_KEY) ?? "[]");
  } catch { /* Blocked storage or a damaged list: whatever could be read still counts. */ }
  return JSON.stringify(tidy([first, ...(Array.isArray(more) ? more : [])]));
}

function write(names: string[]): void {
  const [first, ...more] = names;
  session = null;
  try {
    if (first) localStorage.setItem(FIRST_KEY, first);
    else localStorage.removeItem(FIRST_KEY);
    if (more.length) localStorage.setItem(MORE_KEY, JSON.stringify(more));
    else localStorage.removeItem(MORE_KEY);
  } catch {
    session = names;
  }
  listeners.forEach((listener) => listener());
}

const current = () => JSON.parse(read()) as string[];

/** Put a county in one of the places, or empty that place; the ones after it move up. A county is kept once. */
export function setPlace(index: number, county: string | null, places: readonly string[] = current()): void {
  const names: (string | null)[] = places.map((name, i) => (i !== index && name === county ? null : name));
  names[index] = county;
  write(tidy(names));
}

export const setMyCounty = (county: string | null): void => setPlace(0, county);

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === FIRST_KEY || event.key === MORE_KEY || event.key === null) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** The counties this visitor chose on the overview, at most three; they stay in this browser and are never sent anywhere. */
export function useMyPlaces(): string[] {
  const raw = useSyncExternalStore(subscribe, read);
  return useMemo(() => JSON.parse(raw) as string[], [raw]);
}

/** The first of them, which the other pages start from. */
export const useMyCounty = (): string | null => useMyPlaces()[0] ?? null;
