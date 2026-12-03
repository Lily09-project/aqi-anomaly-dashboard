const KEY = "taiwan-air-lab:favorite-stations";

export function readFavoriteStations(): string[] {
  try {
    const values: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(values) ? [...new Set(values.filter((value): value is string => typeof value === "string"))] : [];
  } catch {
    return [];
  }
}

export function setFavoriteStation(station: string, favorite: boolean): boolean {
  try {
    const names = new Set(readFavoriteStations());
    if (favorite) names.add(station);
    else names.delete(station);
    localStorage.setItem(KEY, JSON.stringify([...names]));
    return true;
  } catch {
    return false;
  }
}
