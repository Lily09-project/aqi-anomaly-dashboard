import { useSyncExternalStore } from "react";

const KEY = "taiwan-air-lab:my-county";
const listeners = new Set<() => void>();
/** Holds the choice for this visit only while the browser refuses to store it. */
let session: string | null = null;

function read(): string | null {
  try {
    return localStorage.getItem(KEY) ?? session;
  } catch {
    return session;
  }
}

export function setMyCounty(county: string | null): void {
  session = null;
  try {
    if (county) localStorage.setItem(KEY, county);
    else localStorage.removeItem(KEY);
  } catch {
    session = county;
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

/** The county this visitor chose on the overview; it stays in this browser and is never sent anywhere. */
export const useMyCounty = (): string | null => useSyncExternalStore(subscribe, read);
