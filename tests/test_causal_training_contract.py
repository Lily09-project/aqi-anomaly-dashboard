from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from src.analytics import forecast, whatif
from src.analytics.panel import build_panels
from src.export_web import training_upstream


def frames():
    rng = np.random.default_rng(32)
    times = pd.date_range("2026-01-01", periods=30*24, freq="h")
    signal = 60 + 10*np.sin(np.arange(len(times))/10) + rng.normal(size=len(times))
    rows = []
    for station, shift in [("A", 0), ("B", 3)]:
        series = np.roll(signal, shift)
        for stamp, value in zip(times, series):
            rows.append(dict(datetime=stamp, site_name=station, aqi=value, pm25=value/3,
                             pm10=value/2, o3=value/4, co=0.4, wind_speed=3.0))
    return pd.DataFrame(rows)


def test_future_changes_do_not_change_training_topology_features_or_parameters():
    raw = frames()
    panels = build_panels(raw, causal=True)
    cut, _ = forecast.split_times(panels["aqi"].index)
    # Include a gap across the split to catch look-ahead interpolation.
    raw = raw[~raw.datetime.between(cut-pd.Timedelta(hours=1), cut+pd.Timedelta(hours=1))]
    changed = raw.copy()
    future = changed.datetime > cut
    for column in ("aqi", "pm25", "pm10", "o3"):
        changed.loc[future, column] += np.arange(int(future.sum()))*0.5 + 100
    a, b = build_panels(raw, causal=True), build_panels(changed, causal=True)
    for variable in a:
        pd.testing.assert_frame_equal(a[variable].loc[:cut], b[variable].loc[:cut])
    up_a, up_b = training_upstream(a), training_upstream(b)
    assert up_a == up_b
    result_a = forecast.fit_forecaster(a, upstream=up_a)
    result_b = forecast.fit_forecaster(b, upstream=up_b)
    for left, right in zip(result_a.horizons, result_b.horizons):
        np.testing.assert_allclose(left.model.coefficients, right.model.coefficients)
        np.testing.assert_allclose(left.model.means, right.model.means)
        assert left.model.intercept == pytest.approx(right.model.intercept)


@pytest.mark.parametrize("unit", ["ppb", "µg/m³", "μg/m³"])
def test_ozone_payload_retains_the_numeric_input_unit_and_parity(unit):
    panels = build_panels(frames(), causal=True)
    _, payload = whatif.fit_whatif(panels, ozone_unit=unit)
    ozone = next(row for row in payload["inputs"] if row["key"] == "o3_now")
    assert ozone["unit"] == unit
    for case in payload["parity_cases"]:
        assert whatif.predict_from_payload(payload, case["inputs"]) == pytest.approx(case["expected"], abs=1e-6)


def test_unknown_ozone_unit_is_rejected():
    with pytest.raises(ValueError, match="ozone unit"):
        whatif.fit_whatif(build_panels(frames(), causal=True), ozone_unit="unknown")


def test_fills_do_not_restart_or_become_labels(monkeypatch, tmp_path):
    from src import preprocess
    raw = frames()
    raw["wind_directions"] = 90
    raw["county"] = "Taipei"
    raw.loc[650:655, "aqi"] = np.nan
    path = tmp_path / "input.csv"
    raw.to_csv(path, index=False)
    monkeypatch.setattr(preprocess, "write_csv", lambda *args, **kwargs: None)
    panels = build_panels(preprocess.preprocess(input_path=path, source_metadata={}), causal=True)
    assert panels["aqi"]["A"].iloc[650:656].notna().tolist() == [True]*3 + [False]*3
    assert panels["aqi_observed"]["A"].iloc[650:656].isna().all()
    labels = whatif.training_table(panels)
    assert not ((labels.station == "A") & labels.origin.isin(raw.datetime.iloc[649:655])).any()
    _, cut = forecast.split_times(panels["aqi"].index)
    climate = forecast._climatology(panels["aqi_observed"], cut)
    table = forecast.design_matrix(panels, climate, 1)
    assert table.target.iloc[649:655].isna().all()


def test_station_coverage_and_latest_forecast_match_full_design():
    panels = build_panels(frames().drop([650, 651, 652]), causal=True)
    result = forecast.fit_forecaster(panels)
    assert result.horizons[0].test_size == 211
    climate = forecast._climatology(panels["aqi_observed"], forecast.split_times(panels["aqi"].index)[0])
    for h in result.horizons:
        assert all(0 <= v <= 1 for v in h.station_coverage.values())
        full = forecast.design_matrix(panels, climate, h.horizon)
        latest = full.groupby("station").tail(1)
        for s, value in zip(latest.station, h.model.predict(latest[result.features].to_numpy())):
            assert result.forecasts[s][h.horizon-1]["p50"] == round(max(value, 0), 1)


def test_wind_direction_is_from_and_only_paired_non_calm_hours_count():
    from src.analytics.propagation import wind_alignment, cross_correlation
    raw = frames()
    raw["wind_directions"] = 270
    raw.loc[0, "wind_speed"] = 0
    raw.loc[1, "wind_directions"] = 90
    meta = {"A": {"latitude": 0, "longitude": 1}, "B": {"latitude": 0, "longitude": 2}}
    link = dict(upstream="A", downstream="B", lag_hours=1)
    result = wind_alignment(raw, meta, link)
    assert result == {"wind_pairs": 718, "wind_alignment": round(717/718, 3)}
    assert wind_alignment(raw, {}, link)["wind_alignment"] is None
    assert all(np.isnan(v) for v in cross_correlation(np.ones(40), np.ones(40), 42).values())


def test_upstream_comparison_uses_the_same_station_and_origin():
    from src.export_web import build_model

    raw = frames()
    gap = raw["datetime"].between(pd.Timestamp("2026-01-28"), pd.Timestamp("2026-01-29"))
    raw.loc[gap & raw["site_name"].eq("A"), "aqi"] = np.nan
    panels = build_panels(raw, causal=True)
    base = forecast.fit_forecaster(panels)
    enhanced = forecast.fit_forecaster(panels, upstream={"B": "A"})
    b, e = base.horizons[0], enhanced.horizons[0]
    assert b.test_size > e.test_size
    paired = b.test_errors.loc[e.test_errors.index]
    assert len(paired) == e.test_size
    assert round(paired.mean(), 2) != round(b.test_mae, 2)

    rows = build_model(base, enhanced, ["B"], panels)["horizons"]
    assert rows[0]["mae_without_upstream"] == pytest.approx(round(paired.mean(), 2))
    assert rows[0]["downstream_mae_without_upstream"] == pytest.approx(round(paired.loc["B"].mean(), 2))
    assert rows[0]["downstream_mae"] == pytest.approx(round(e.test_errors.loc["B"].mean(), 2))
