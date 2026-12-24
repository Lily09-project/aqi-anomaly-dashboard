"""Rules the published air-quality snapshot must satisfy."""
from datetime import datetime, timedelta


def check(data: dict) -> list[str]:
    problems = []
    overview, grid, model = data["overview.json"], data["map.json"], data["model.json"]
    names = [row["station"] for row in overview["stations"]]
    if len(names) != len(set(names)):
        problems.append("overview.json repeats a station")
    times = [datetime.fromisoformat(t) for t in grid["times"]]
    if any(b - a != timedelta(hours=1) for a, b in zip(times, times[1:])):
        problems.append("map.json hours are not consecutive")
    if grid["now"] and grid["now"] not in grid["times"]:
        problems.append("map.json current hour is not on its time axis")
    for cell in grid["cells"]:
        where = f"map cell {cell['latitude']},{cell['longitude']}"
        for layer, values in cell["layers"].items():
            if len(values) != len(times):
                problems.append(f"{where}: {layer} has {len(values)} of {len(times)} hours")
            if any(v is not None and (v < 0 or (layer == "aqi" and v > 500)) for v in values):
                problems.append(f"{where}: {layer} outside its valid range")
    horizons = [row["h"] for row in model["horizons"]]
    if horizons != sorted(set(horizons)):
        problems.append("model.json horizons are not unique and ascending")
    for row in model["horizons"]:
        if row["rmse"] + 1e-9 < row["mae"]:
            problems.append(f"horizon {row['h']}: RMSE below MAE is impossible")
    return problems
