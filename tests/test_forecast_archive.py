from __future__ import annotations

import copy
import hashlib
import json

import pandas as pd
import pytest
import requests

from src import forecast_archive as fa

SOURCE = {"data_source": "CAMS", "aqi_standard": "U.S. EPA AQI"}


def _overview(latest: str, base: float = 50.0) -> dict:
    origin = pd.Timestamp(latest)
    return {"latest": latest, "stations": [{"station": name, "forecast": [
        {"h": h, "t": (origin + pd.Timedelta(hours=h)).strftime("%Y-%m-%dT%H:%M:%S+08:00"), "p10": base - 5, "p50": base, "p90": base + h}
        for h in range(1, 25)]} for name in ("甲", "乙")]}


def _observed(end: str, hours: int = 48, value: float = 60.0) -> pd.DataFrame:
    index = pd.date_range(end=end, periods=hours, freq="h")
    return pd.DataFrame({"甲": value, "乙": value + 1}, index=index)


def _new(latest: str, base: float = 50.0) -> dict:
    return fa.snapshot(_overview(latest, base), "2026-12-24T00:00:00Z", "abc")


@pytest.fixture
def archive() -> dict:
    return fa.update(None, _new("2026-12-24T05:00"), _observed("2026-12-24T05:00"), SOURCE)


class Site:
    """The two public files, with optional failures before a good answer."""

    def __init__(self, files: dict[str, bytes], failures: int = 0) -> None:
        self.files, self.failures, self.calls = files, failures, 0

    def get(self, url: str, **_: object) -> requests.Response:
        self.calls += 1
        response = requests.Response()
        name = url.removeprefix(fa.SITE)
        if self.failures:
            self.failures -= 1
            raise requests.ConnectionError("offline")
        response.status_code = 200 if name in self.files else 404
        response._content = self.files.get(name, b"")
        return response


def _site(content: bytes, **kwargs: int) -> Site:
    deployment = {"files": {f"data/{fa.FILE}": hashlib.sha256(content).hexdigest()}}
    return Site({"deployment.json": json.dumps(deployment).encode(), f"data/{fa.FILE}": content}, **kwargs)


def test_first_forecast_is_saved_without_values_that_are_not_known_yet(archive: dict) -> None:
    assert [s["origin"] for s in archive["snapshots"]] == ["2026-12-24T05:00"]
    assert archive["snapshots"][0]["stations"]["甲"]["p90"] == [50.0 + h for h in range(1, 25)]
    assert archive["later_values"] == {"甲": {}, "乙": {}}


def test_later_values_are_added_only_for_forecast_hours(archive: dict) -> None:
    result = fa.update(archive, _new("2026-12-24T11:00"), _observed("2026-12-24T11:00"), SOURCE)
    assert [s["origin"] for s in result["snapshots"]] == ["2026-12-24T05:00", "2026-12-24T11:00"]
    assert result["later_values"]["甲"] == {f"2026-12-24T{h:02d}:00": 60.0 for h in range(6, 12)}


@pytest.mark.parametrize("zone", ["+08:00", "UTC"])
def test_later_values_match_whatever_zone_the_source_uses(archive: dict, zone: str) -> None:
    """Production readings are indexed with an offset; they once matched no saved hour at all."""
    observed = _observed("2026-12-24T11:00")
    observed.index = observed.index.tz_localize("+08:00").tz_convert(zone)
    result = fa.update(archive, _new("2026-12-24T11:00"), observed, SOURCE)
    assert result["later_values"]["甲"] == {f"2026-12-24T{h:02d}:00": 60.0 for h in range(6, 12)}


def test_a_saved_forecast_never_changes(archive: dict) -> None:
    before = copy.deepcopy(archive)
    result = fa.update(archive, _new("2026-12-24T05:00", base=99), _observed("2026-12-24T05:00"), SOURCE)
    assert result["snapshots"] == before["snapshots"]
    assert archive == before


def test_values_stay_after_the_source_stops_returning_them_and_gaps_are_not_filled(archive: dict) -> None:
    known = fa.update(archive, _new("2026-12-24T11:00"), _observed("2026-12-24T11:00"), SOURCE)
    observed = _observed("2027-03-01T00:00")
    observed.iloc[-1, 0] = None
    result = fa.update(known, _new("2027-02-28T22:00"), observed, SOURCE)
    assert result["later_values"]["甲"] == {**known["later_values"]["甲"], "2027-02-28T23:00": 60.0}
    assert len(result["snapshots"]) == 3


def test_revised_values_replace_the_earlier_estimate(archive: dict) -> None:
    known = fa.update(archive, _new("2026-12-24T11:00"), _observed("2026-12-24T11:00"), SOURCE)
    revised = fa.update(known, _new("2026-12-24T11:00"), _observed("2026-12-24T11:00", value=70), SOURCE)
    assert set(revised["later_values"]["甲"].values()) == {70.0}


def test_forecast_must_cover_the_next_24_hours() -> None:
    overview = _overview("2026-12-24T05:00")
    overview["stations"][1]["forecast"].pop()
    with pytest.raises(fa.ArchiveError, match="乙"):
        fa.snapshot(overview, "", None)


def test_live_archive_is_read_after_a_short_outage(archive: dict) -> None:
    assert fa.download(_site(json.dumps(archive).encode(), failures=2), wait=0) == archive


def test_only_a_deployment_without_an_archive_starts_a_new_one() -> None:
    assert fa.download(Site({"deployment.json": b'{"files":{"index.html":"0"}}'}), wait=0) is None


@pytest.mark.parametrize("site", [
    Site({}),
    Site({"deployment.json": b"<html>"}),
    Site({"deployment.json": b"[]"}),
    Site({"deployment.json": json.dumps({"files": {f"data/{fa.FILE}": "0"}}).encode()}),
    Site({"deployment.json": json.dumps({"files": {f"data/{fa.FILE}": "0"}}).encode(), f"data/{fa.FILE}": b"{}"}),
    _site(b"{}"),
    _site(b'{"schema_version":1,"snapshots":[],"later_values":{}}', failures=3),
])
def test_an_unreadable_archive_stops_the_build_instead_of_starting_over(site: Site) -> None:
    with pytest.raises(fa.ArchiveError):
        fa.download(site, wait=0)


@pytest.mark.parametrize("damage", [
    lambda a: a.update(schema_version=2),
    lambda a: a["snapshots"].append(a["snapshots"][0]),
    lambda a: a["snapshots"][0].update(stations={}),
    lambda a: a["snapshots"][0]["stations"]["甲"]["p50"].pop(),
    lambda a: a["snapshots"][0]["stations"]["甲"]["p10"].__setitem__(0, 500),
    lambda a: a["snapshots"][0]["stations"]["甲"]["p50"].__setitem__(0, None),
    lambda a: a["later_values"]["甲"].update({"2026-12-24T06:00": "60"}),
    lambda a: a["later_values"]["甲"].update({"yesterday": 60}),
])
def test_damaged_archives_are_rejected(archive: dict, damage) -> None:
    damage(archive)
    with pytest.raises(fa.ArchiveError):
        fa.check(archive)


def test_simulated_forecasts_are_never_saved(tmp_path, monkeypatch) -> None:
    (tmp_path / "overview.json").write_text(json.dumps(_overview("2026-12-24T05:00")), encoding="utf-8")
    (tmp_path / "provenance.json").write_text('{"is_simulated":true,"is_model_estimate":false}', encoding="utf-8")
    monkeypatch.setattr(fa, "project_path", lambda _: tmp_path)
    monkeypatch.setattr("sys.argv", ["forecast_archive"])
    with pytest.raises(fa.ArchiveError, match="verified public source"):
        fa.main()
    assert not (tmp_path / fa.FILE).exists()


def test_the_site_can_verify_the_archive_through_its_manifest(archive: dict, tmp_path) -> None:
    (tmp_path / "manifest.json").write_text('{"schema_version":"2.0","files":{"overview.json":"abc"}}', encoding="utf-8")
    fa.publish(tmp_path, archive)
    manifest = json.loads((tmp_path / "manifest.json").read_text(encoding="utf-8"))
    digest = hashlib.sha256((tmp_path / fa.FILE).read_bytes()).hexdigest()
    assert manifest == {"schema_version": "2.0", "files": {"overview.json": "abc", fa.FILE: digest}}
