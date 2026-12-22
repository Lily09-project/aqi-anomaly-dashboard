import pytest
import math
from src.analytics.aqi_scale import aqi, category


def test_hourly_demo_boundaries_and_missing_pollutants():
    missing = float("nan")
    assert math.isnan(aqi(missing, missing, missing))
    assert category(missing)[0] == "unknown"
    for concentration, expected in [(0, 0), (15.4, 50), (15.5, 51), (35.4, 100), (35.5, 101)]:
        assert aqi(concentration, missing, 0) == pytest.approx(expected)
    assert aqi(0, 125, 0) == pytest.approx(100)
    assert category(50)[0] == "good"
    assert category(51)[0] == "moderate"
