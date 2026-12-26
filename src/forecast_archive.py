"""Keep every published forecast, with the values the same source later reports for those hours.

The public site is the store: each production build downloads the archive that is live, checks it
against the digest in deployment.json, adds the new forecast and publishes the result. The workflow
therefore needs no write access to the repository. If the live archive cannot be read or verified the
build stops, because publishing without it would erase the history.

Usage: python -m src.forecast_archive [--previous FILE]
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import pandas as pd
import requests

from src.analytics.panel import build_panels
from src.export_web import DEFAULT_OUT, _iso, _num, _write_json
from src.utils import load_config, project_path, resolve_path

SITE = "https://lily09-project.github.io/aqi-anomaly-dashboard/"
FILE = "forecast-history.json"
SCHEMA_VERSION = 1
HOURS = 24
BANDS = ("p10", "p50", "p90")
NOTE = "Later values are CAMS model estimates from the same source, not station measurements. They are refreshed while the source still returns the hour."


class ArchiveError(RuntimeError):
    """The archive is missing, damaged or would lose saved forecasts."""


def _get(url: str, client: Any, wait: float) -> bytes:
    for attempt in range(3):
        try:
            # A unique query avoids the ten-minute CDN copy of an earlier deployment.
            response = client.get(url, params={"at": time.time_ns()}, timeout=30)
            response.raise_for_status()
            return response.content
        except requests.RequestException as exc:
            if attempt == 2:
                raise ArchiveError(f"Cannot read {url}: {exc}") from exc
            time.sleep(wait)
    raise AssertionError("unreachable")


def download(client: Any = requests, wait: float = 10) -> dict[str, Any] | None:
    """Return the live archive, or None when the live deployment has never published one."""
    try:
        files = json.loads(_get(SITE + "deployment.json", client, wait))["files"]
        digest = files.get(f"data/{FILE}")
    except (ValueError, KeyError, TypeError, AttributeError) as exc:
        raise ArchiveError("deployment.json is not readable") from exc
    if digest is None:
        return None
    content = _get(f"{SITE}data/{FILE}", client, wait)
    if hashlib.sha256(content).hexdigest() != digest:
        raise ArchiveError("The live archive does not match its published digest")
    return check(json.loads(content))


def _hour(value: Any) -> pd.Timestamp:
    stamp = pd.Timestamp(datetime.strptime(value, "%Y-%m-%dT%H:%M"))
    if stamp.minute:
        raise ValueError(f"not a whole hour: {value}")
    return stamp


def _is_value(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def check(archive: Any) -> dict[str, Any]:
    """Reject an archive that a later comparison could not use."""
    try:
        if archive["schema_version"] != SCHEMA_VERSION:
            raise ValueError("unknown schema version")
        origins = [_hour(snapshot["origin"]) for snapshot in archive["snapshots"]]
        if origins != sorted(set(origins)):
            raise ValueError("origins are not unique and ordered")
        for snapshot in archive["snapshots"]:
            if not snapshot["stations"]:
                raise ValueError(f"{snapshot['origin']}: no stations")
            for name, bands in snapshot["stations"].items():
                rows = list(zip(*(bands[band] for band in BANDS), strict=True))
                if len(rows) != HOURS or not all(_is_value(v) for row in rows for v in row) or any(a > b or b > c for a, b, c in rows):
                    raise ValueError(f"{snapshot['origin']} {name}: invalid forecast")
        for name, values in archive["later_values"].items():
            if not all(_hour(hour) is not None and _is_value(value) for hour, value in values.items()):
                raise ValueError(f"{name}: invalid later value")
    except (KeyError, TypeError, ValueError, AttributeError) as exc:
        raise ArchiveError(f"Invalid forecast archive: {exc}") from exc
    return archive


def snapshot(overview: dict[str, Any], saved_at: str, revision: str | None) -> dict[str, Any]:
    origin = _hour(overview["latest"])
    expected = [_iso(origin + pd.Timedelta(hours=h)) for h in range(1, HOURS + 1)]
    stations = {}
    for station in overview["stations"]:
        # Production forecasts carry an explicit +08:00; the archive keeps Taiwan time without it.
        if [hour["t"][:16] for hour in station["forecast"]] != expected:
            raise ArchiveError(f"{station['station']}: the forecast does not cover the {HOURS} hours after {overview['latest']}")
        stations[station["station"]] = {band: [hour[band] for hour in station["forecast"]] for band in BANDS}
    return {"origin": _iso(origin), "saved_at": saved_at, "revision": revision, "stations": stations}


def update(previous: dict[str, Any] | None, new: dict[str, Any], observed: pd.DataFrame, source: dict[str, Any]) -> dict[str, Any]:
    """Add one forecast and the values now known. A forecast that is already saved never changes."""
    saved = previous["snapshots"] if previous else []
    if new["origin"] not in {item["origin"] for item in saved}:
        saved = sorted([*saved, new], key=lambda item: item["origin"])
    wanted: dict[str, set[pd.Timestamp]] = {}
    for item in saved:
        origin = _hour(item["origin"])
        for name in item["stations"]:
            wanted.setdefault(name, set()).update(origin + pd.Timedelta(hours=h) for h in range(1, HOURS + 1))
    later = {name: dict(values) for name, values in (previous["later_values"] if previous else {}).items()}
    # Production readings carry the Taiwan offset; saved hours are Taiwan time without one.
    if observed.index.tz is not None:
        observed = observed.tz_convert("Asia/Taipei").tz_localize(None)
    for name in observed.columns.intersection(list(wanted)):
        series = observed[name].dropna()
        later.setdefault(name, {}).update({_iso(t): _num(v) for t, v in series[series.index.isin(wanted[name])].items()})
    return check({
        "schema_version": SCHEMA_VERSION, "timezone": "Asia/Taipei", "horizon_hours": HOURS,
        "data_source": source["data_source"], "aqi_standard": source["aqi_standard"], "note": NOTE,
        "snapshots": saved, "later_values": later,
    })


def publish(out: Path, archive: dict[str, Any]) -> None:
    """Write the archive and list it in the manifest, so the site verifies it like every other data file."""
    manifest = json.loads((out / "manifest.json").read_text(encoding="utf-8"))
    manifest["files"][FILE] = _write_json(out / FILE, archive)
    _write_json(out / "manifest.json", manifest)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--previous", type=Path, help="start from this file instead of the live archive")
    args = parser.parse_args()
    out = project_path(str(DEFAULT_OUT))
    overview, source = (json.loads((out / name).read_text(encoding="utf-8")) for name in ("overview.json", "provenance.json"))
    if source["is_simulated"] or not source["is_model_estimate"]:
        raise ArchiveError("Only forecasts from the verified public source are saved")
    previous = check(json.loads(args.previous.read_text(encoding="utf-8"))) if args.previous else download()
    cleaned = pd.read_csv(resolve_path(load_config(), "data.cleaned_file"))
    saved_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    archive = update(previous, snapshot(overview, saved_at, os.environ.get("GITHUB_SHA")), build_panels(cleaned, causal=True)["aqi_observed"], source)
    publish(out, archive)
    before, after = len(previous["snapshots"]) if previous else 0, len(archive["snapshots"])
    print(f"Forecast archive: {before} -> {after} forecasts, first {archive['snapshots'][0]['origin']}, "
          f"{sum(map(len, archive['later_values'].values()))} later values, {(out / FILE).stat().st_size} bytes")


if __name__ == "__main__":
    main()
