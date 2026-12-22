from random import Random

import pytest
from src.analytics.aqi_scale import aqi, category


def test_independent_interpolation_and_worst_pollutant():
    rng = Random(20261222)
    for _ in range(500):
        fine = rng.uniform(0, 15.4)
        coarse = rng.uniform(0, 54)
        ozone = rng.uniform(55, 70)
        assert aqi(fine, coarse, 0) == pytest.approx(50 * max(fine / 15.4, coarse / 54))
        assert aqi(fine, coarse, ozone) == pytest.approx(51 + 49 * (ozone - 55) / 15)
    for x, label in [(50, "good"), (100, "moderate"), (150, "sensitive"), (200, "unhealthy")]:
        assert category(x)[0] == label
        assert category(x + 0.001)[0] != label
