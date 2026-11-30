import { hoursSince } from "./format";

/** A model snapshot this old has missed several scheduled refreshes. */
export const STALE_AFTER_HOURS = 30;

export function forecastStatus(latest: string, nowMs: number, isModel: boolean, availableHours: number, requiredHours: number) {
  const age = hoursSince(latest, nowMs);
  const stale = isModel && age !== null && age >= STALE_AFTER_HOURS;
  const state = stale || availableHours === 0 ? "expired" : availableHours < requiredHours ? "short" : "available";
  return { stale, state, hours: stale ? 0 : availableHours } as const;
}
