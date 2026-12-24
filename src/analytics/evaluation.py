"""Extra test-period scores computed from the published forecast errors.

Reads the errors the forecaster already reports; it never fits or changes a model.
"""
from __future__ import annotations

import math

import pandas as pd

HIGH_AQI = 100


def horizon_scores(errors: pd.Series, observed: pd.DataFrame, horizon: int, high: float = HIGH_AQI) -> dict[str, float | int | None]:
    """RMSE, and MAE against persistence for hours whose actual AQI was above ``high``.

    ``errors`` holds absolute errors indexed by (station, origin).
    """
    if errors.empty:
        raise ValueError("no forecast errors to score")
    stations = errors.index.get_level_values("station")
    origins = pd.DatetimeIndex(errors.index.get_level_values("origin"))
    lookup = observed.stack()
    actual = lookup.reindex(pd.MultiIndex.from_arrays([origins + pd.Timedelta(hours=horizon), stations])).to_numpy()
    start = lookup.reindex(pd.MultiIndex.from_arrays([origins, stations])).to_numpy()
    selected = (actual > high) & ~pd.isna(start)
    count = int(selected.sum())
    values = errors.to_numpy()
    return {
        "rmse": math.sqrt(float((values**2).mean())),
        "high_count": count,
        "high_mae": float(values[selected].mean()) if count else None,
        "high_persistence_mae": float(abs(actual[selected] - start[selected]).mean()) if count else None,
    }
