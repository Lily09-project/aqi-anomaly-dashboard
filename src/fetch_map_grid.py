"""Fetch the CAMS cells that cover Taiwan for the map page.

The map needs more cells than the four the forecast models are trained on, so this is a separate,
optional request: if it fails, the map says so and everything else still publishes.

CAMS Global sits on a 0.4 degree lattice whose cell centres are multiples of 0.4. The API echoes
coordinates rounded to 0.1 degree instead of the cell centre, so two places can report the same
coordinates and still belong to different cells. Asking for the centres themselves avoids that.
"""
from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import pandas as pd

from src.fetch_open_meteo import (
    AIR_URL, API_STEP, TAIPEI, VALUE_RANGES, _get_json, _hourly, _longest_null_run, _nullable_number, _number, requests,
)
from src.utils import load_config, resolve_path, write_json

CELL_DEGREES = 0.4
PAST_HOURS = 48
# The request covers today and the next two days. The last hours are the first to be missing, so the grid may end
# earlier, but never before a full day ahead.
FORECAST_DAYS = 3
MIN_FUTURE_HOURS = 24
LAYERS = (("aqi", "us_aqi"), ("pm25", "pm2_5"), ("pm10", "pm10"), ("o3", "ozone"))
FILE_NAME = "cams_map_grid.json"
# Cells that overlap Taiwan's main island, then Penghu, Kinmen and Matsu.
CELL_CENTRES: tuple[tuple[float, float], ...] = (
    (25.2, 121.2), (25.2, 121.6), (25.2, 122.0),
    (24.8, 120.8), (24.8, 121.2), (24.8, 121.6), (24.8, 122.0),
    (24.4, 120.4), (24.4, 120.8), (24.4, 121.2), (24.4, 121.6),
    (24.0, 120.4), (24.0, 120.8), (24.0, 121.2), (24.0, 121.6),
    (23.6, 120.0), (23.6, 120.4), (23.6, 120.8), (23.6, 121.2), (23.6, 121.6),
    (23.2, 120.0), (23.2, 120.4), (23.2, 120.8), (23.2, 121.2),
    (22.8, 120.0), (22.8, 120.4), (22.8, 120.8), (22.8, 121.2),
    (22.4, 120.4), (22.4, 120.8), (22.0, 120.8),
    (23.6, 119.6), (24.4, 118.4), (26.0, 120.0),
)


def cell_of(latitude: float, longitude: float) -> tuple[float, float]:
    """Centre of the CAMS cell containing a coordinate."""
    return round(round(latitude / CELL_DEGREES) * CELL_DEGREES, 1), round(round(longitude / CELL_DEGREES) * CELL_DEGREES, 1)


def grid_path(config: dict[str, Any]) -> Path:
    return resolve_path(config, "data.raw_dir") / FILE_NAME


def _last_hour(item: dict[str, Any]) -> pd.Timestamp:
    """The last hour this cell has an AQI for."""
    times, arrays = _hourly(item, ("us_aqi",))
    return max(stamp for stamp, value in zip(times, arrays["us_aqi"]) if value is not None)


def _series(item: dict[str, Any], start: pd.Timestamp, end: pd.Timestamp) -> tuple[list[pd.Timestamp], dict[str, list[float | None]]]:
    times, arrays = _hourly(item, tuple(field for _, field in LAYERS))
    keep = [i for i, stamp in enumerate(times) if start <= stamp <= end]
    if len(keep) != int((end - start) / API_STEP) + 1 or any(times[b] - times[a] != API_STEP for a, b in zip(keep, keep[1:])):
        raise ValueError("map series does not cover the requested hours")
    layers: dict[str, list[float | None]] = {}
    for name, field in LAYERS:
        low, high = VALUE_RANGES[name]
        values = pd.Series([_nullable_number(arrays[field][i], field) for i in keep])
        if _longest_null_run(values) > 6 or ((values < low) | (values > high)).any():
            raise ValueError(f"{field} map values are incomplete or physically invalid")
        layers[name] = [None if pd.isna(v) else round(float(v), 1) for v in values]
    return [times[i] for i in keep], layers


def fetch_map_grid(config: dict[str, Any] | None = None, *, client: Any = None, now: datetime | None = None) -> Path | None:
    """Write the grid snapshot, or remove any older one and return None."""
    target = grid_path(config or load_config())
    # An older grid must never be published next to newer station data.
    target.unlink(missing_ok=True)
    current = pd.Timestamp(now or datetime.now(timezone.utc)).tz_convert(TAIPEI).floor("h")
    start = current - pd.Timedelta(hours=PAST_HOURS)
    end = current.normalize() + pd.Timedelta(days=FORECAST_DAYS) - API_STEP
    try:
        payload = _get_json(client or requests, AIR_URL, {
            "latitude": ",".join(str(lat) for lat, _ in CELL_CENTRES),
            "longitude": ",".join(str(lon) for _, lon in CELL_CENTRES),
            "hourly": ",".join(field for _, field in LAYERS), "past_days": 3, "forecast_days": FORECAST_DAYS,
            "timezone": "Asia/Taipei", "cell_selection": "nearest", "domains": "cams_global",
        })
        if not isinstance(payload, list) or len(payload) != len(CELL_CENTRES):
            raise ValueError("unexpected map response")
        # Every cell must end at the same hour, or the counties could not be ranked against each other.
        end = min(end, *(_last_hour(item) for item in payload))
        if end < current + pd.Timedelta(hours=MIN_FUTURE_HOURS):
            raise ValueError("map forecast is shorter than a day")
        cells = []
        times: list[pd.Timestamp] = []
        for (lat, lon), item in zip(CELL_CENTRES, payload):
            if abs(_number(item.get("latitude"), "latitude") - lat) > 0.11 or abs(_number(item.get("longitude"), "longitude") - lon) > 0.11:
                raise ValueError("API answered for a different cell")
            cell_times, layers = _series(item, start, end)
            if times and cell_times != times:
                raise ValueError("map cells are not time aligned")
            times = cell_times
            cells.append({"latitude": lat, "longitude": lon, "layers": layers})
        write_json(target, {
            "now": current.strftime("%Y-%m-%dT%H:%M"), "times": [t.strftime("%Y-%m-%dT%H:%M") for t in times], "cells": cells,
        })
        return target
    except Exception as exc:
        print(f"Map grid unavailable; the map page will say so: {type(exc).__name__}: {' '.join(str(exc).split())[:160]}")
        return None
