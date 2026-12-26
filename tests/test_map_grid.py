from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import numpy as np
import pandas as pd
import pytest

from src import export_web, fetch_map_grid as grid
from src.analytics.evaluation import horizon_scores
from src.fetch_open_meteo import AIR_URL
from src.station_registry import load_station_registry
from tests.test_open_meteo import FakeResponse

NOW = datetime(2026, 10, 20, 14, 35, tzinfo=ZoneInfo("Asia/Taipei"))
CONFIG = {"data": {"raw_dir": ".pytest-tmp-map"}}


def _payload() -> list[dict]:
    times = pd.date_range("2026-10-17T00:00", periods=144, freq="h")
    return [
        {"latitude": lat + 0.04, "longitude": lon, "hourly": {
            "time": [t.isoformat(timespec="minutes") for t in times],
            "us_aqi": [i] * 144, "pm2_5": list(np.arange(144.0)), "pm10": [20.0] * 144, "ozone": [60.0] * 144}}
        for i, (lat, lon) in enumerate(grid.CELL_CENTRES)
    ]


class Client:
    def __init__(self, payload):
        self.payload, self.params = payload, None

    def get(self, url, **kwargs):
        assert url == AIR_URL
        self.params = kwargs["params"]
        return FakeResponse(self.payload, url=url)


@pytest.fixture(autouse=True)
def raw_dir(monkeypatch, tmp_path: Path) -> Path:
    monkeypatch.setattr(grid, "resolve_path", lambda _config, _key: tmp_path)
    return tmp_path


def test_grid_runs_from_48_hours_ago_to_the_end_of_the_day_after_tomorrow(raw_dir: Path) -> None:
    client = Client(_payload())
    path = grid.fetch_map_grid(CONFIG, client=client, now=NOW)
    data = json.loads(path.read_text(encoding="utf-8"))
    assert data["now"] == "2026-10-20T14:00"
    assert (data["times"][0], data["times"][-1], len(data["times"])) == ("2026-10-18T14:00", "2026-10-22T23:00", 106)
    # Hour 38 of the fixture is 2026-10-18T14:00, so values stay attached to their own hour.
    assert data["cells"][3]["layers"]["pm25"][:2] == [38.0, 39.0]
    assert [c["layers"]["aqi"][0] for c in data["cells"]] == list(range(len(grid.CELL_CENTRES)))
    assert client.params["domains"] == "cams_global"


def test_grid_ends_where_the_first_cell_runs_out_but_never_before_a_full_day(raw_dir: Path) -> None:
    def missing_after(hour: str) -> list[dict]:
        payload = _payload()
        series = payload[5]["hourly"]
        first = series["time"].index(hour) + 1
        for field in ("us_aqi", "pm2_5", "pm10", "ozone"):
            series[field][first:] = [None] * (144 - first)
        return payload

    path = grid.fetch_map_grid(CONFIG, client=Client(missing_after("2026-10-21T18:00")), now=NOW)
    data = json.loads(path.read_text(encoding="utf-8"))
    assert data["times"][-1] == "2026-10-21T18:00"
    assert all(len(cell["layers"]["aqi"]) == len(data["times"]) for cell in data["cells"])
    # 23 hours ahead is not enough for anything the site promises.
    assert grid.fetch_map_grid(CONFIG, client=Client(missing_after("2026-10-21T13:00")), now=NOW) is None


@pytest.mark.parametrize("damage", [
    lambda p: p.pop(),
    lambda p: p[0].update(latitude=p[0]["latitude"] + 0.4),
    lambda p: p[2]["hourly"]["pm10"].__setitem__(60, -1),
    lambda p: p[2]["hourly"]["ozone"].__setitem__(slice(60, 70), [None] * 10),
    lambda p: [p[1]["hourly"][k].pop() for k in list(p[1]["hourly"])] and [p[1]["hourly"][k].__delitem__(slice(80, None)) for k in p[1]["hourly"]],
])
def test_bad_grid_is_dropped_together_with_the_previous_one(raw_dir: Path, damage) -> None:
    old = raw_dir / grid.FILE_NAME
    old.write_text("{}", encoding="utf-8")
    payload = _payload()
    damage(payload)
    assert grid.fetch_map_grid(CONFIG, client=Client(payload), now=NOW) is None
    assert not old.exists()


def test_every_county_seat_falls_in_a_requested_cell() -> None:
    counties = load_station_registry()["counties"]
    cells = {name: grid.cell_of(c["latitude"], c["longitude"]) for name, c in counties.items()}
    assert set(cells.values()) <= set(grid.CELL_CENTRES)
    # Checked against live API values on 2026-12-24: these pairs shared or did not share one series.
    assert cells["臺南市"] == cells["高雄市"] == (22.8, 120.4)
    assert cells["臺中市"] == cells["南投縣"] != cells["彰化縣"]
    assert cells["新竹市"] != cells["新竹縣"] == cells["桃園市"]
    assert len(set(grid.CELL_CENTRES)) == len(grid.CELL_CENTRES)


def test_map_export_reports_missing_or_old_grids() -> None:
    latest = pd.Timestamp("2026-10-20T14:00")
    cell = {"latitude": 22.8, "longitude": 120.4, "layers": {}}
    current = {"now": "2026-10-20T14:00", "times": ["2026-10-20T14:00"], "cells": [cell]}
    ready = export_web.build_map(current, latest, "μg/m³", False)
    assert ready["status"] == "ok" and set(ready["cells"][0]["counties"]) == {"臺南市", "高雄市"}
    assert ready["cells"][0]["near"] == "高雄市"
    # API panels carry a time zone; 06:00 UTC is 14:00 in Taiwan.
    for aware in (latest.tz_localize("Asia/Taipei"), latest.tz_localize("Asia/Taipei").tz_convert("UTC")):
        assert export_web.build_map(current, aware, "μg/m³", False) == ready
    assert export_web.build_map(None, latest, "μg/m³", False)["status"] == "unavailable"
    old = export_web.build_map({**current, "now": "2026-10-17T14:00"}, latest, "μg/m³", False)
    assert old["status"] == "unavailable" and old["cells"] == [] and old["times"] == []


def test_horizon_scores_match_hand_calculation() -> None:
    times = pd.date_range("2026-01-01", periods=4, freq="h")
    observed = pd.DataFrame({"a": [90.0, 120.0, 100.0, 150.0]}, index=times)
    index = pd.MultiIndex.from_arrays([["a"] * 3, times[:3]], names=["station", "origin"])
    scores = horizon_scores(pd.Series([3.0, 4.0, 12.0], index=index), observed, 1)
    assert scores["rmse"] == pytest.approx((169 / 3) ** 0.5)
    # Targets are 120, 100 and 150; exactly 100 is not above 100.
    assert scores["high_count"] == 2
    assert scores["high_mae"] == pytest.approx(7.5)
    assert scores["high_persistence_mae"] == pytest.approx((30 + 50) / 2)
    calm = horizon_scores(pd.Series([1.0], index=index[1:2]), observed, 1)
    assert calm["high_count"] == 0 and calm["high_mae"] is None
