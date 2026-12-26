from __future__ import annotations

import re
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def _launcher() -> str:
    return (ROOT / "run_project.bat").read_text(encoding="utf-8")


def test_validation_mode_never_claims_the_site_will_start() -> None:
    launcher = _launcher()
    validation_exit = launcher.index("Validation completed successfully. Web server launch skipped.")
    start_message = launcher.index("Starting Taiwan Air Lab")
    assert validation_exit < start_message


def test_launcher_validation_is_complete_and_unknown_arguments_fail_closed() -> None:
    launcher = _launcher()
    for command in (
        '"%PY%" -m pip check',
        '"%PY%" run_all.py --mode sample',
        '"%PY%" -m compileall -q run_all.py src scripts tests',
        "scripts\\validate_public_release.py",
        '"%PY%" -W error -m pytest -q -p no:cacheprovider --basetemp "%PYTEST_BASETEMP%"',
        '"%PY%" -m pip install --disable-pip-version-check -r requirements-security.txt',
        '"%PY%" -m pip install --disable-pip-version-check --upgrade "pip>=26.2"',
        '"%PY%" -m bandit -q --severity-level high --confidence-level high -r src scripts run_all.py',
        '"%PY%" -m ruff check src scripts tests run_all.py',
        '"%PY%" -m pip_audit --strict --progress-spinner off',
        "call npm ci --no-audit --no-fund",
        "call npm run typecheck",
        "call npm run lint",
        "call npm run coverage",
        "call npm run build",
        "call npm run size",
    ):
        assert command in launcher, command
    assert 'if /I "%~1"=="--help" goto :usage' in launcher
    assert "[ERROR] Unsupported argument: %~1" in launcher
    assert "exit /b 2" in launcher
    assert 'rmdir /s /q "%PYTEST_BASETEMP%"' in launcher
    assert 'if /I not "%~1"=="--validate" pause' in launcher


def test_launcher_serves_the_site_on_loopback_only() -> None:
    launcher = _launcher()
    assert "call npm run preview -- --host 127.0.0.1" in launcher
    assert "0.0.0.0" not in launcher


def test_launcher_rejects_unsupported_python_versions() -> None:
    launcher = _launcher()
    assert launcher.count("sys.version_info >= (3, 11)") >= 3
    assert "Python 3.11 or newer was not found" in launcher


def test_launcher_preserves_existing_environments_on_validation_failure() -> None:
    launcher = _launcher()
    assert 'rmdir /s /q ".venv"' not in launcher
    assert "Existing .venv uses unsupported Python. Preserve or move it" in launcher
    assert "Existing .venv is broken. Preserve or move it" in launcher


def test_pytest_defaults_to_project_local_temp_directory() -> None:
    assert "--basetemp=.pytest-tmp" in (ROOT / "pytest.ini").read_text(encoding="utf-8")


def test_security_audit_checks_the_locked_dependency_graph() -> None:
    workflow = (ROOT / ".github" / "workflows" / "security.yml").read_text(encoding="utf-8")
    assert "python -m pip_audit -r requirements-lock-py312.txt --no-deps" in workflow
    assert "npm audit" in workflow


def test_quality_gate_executes_windows_launcher_and_the_web_gate() -> None:
    workflow = (ROOT / ".github" / "workflows" / "quality.yml").read_text(encoding="utf-8")
    assert "windows-launcher:" in workflow
    assert "runs-on: windows-latest" in workflow
    assert "run_project.bat --validate" in workflow
    for step in ("npm run typecheck", "npm run lint", "npm run coverage", "npm run size", "npm run e2e"):
        assert step in workflow, step


def test_pages_publishes_only_the_built_web_app() -> None:
    workflow = (ROOT / ".github" / "workflows" / "pages.yml").read_text(encoding="utf-8")
    assert "path: web/dist" in workflow
    assert "smoke:" in workflow


def test_pages_retries_a_stalled_open_meteo_fetch_and_checks_live_data_digests() -> None:
    workflow = (ROOT / ".github" / "workflows" / "pages.yml").read_text(encoding="utf-8")
    # A transient Open-Meteo stall gets two more whole-fetch attempts, still in strict mode.
    assert "for attempt in 1 2 3; do" in workflow
    assert workflow.count("python run_all.py --mode api --require-api") == 1
    # The deployment record covers the data files, and the live check accepts and requires them.
    assert '(root / "data").glob("*.json")' in workflow
    assert '"data/manifest.json" in deployed["files"]' in workflow
    # A root file that is recorded but unknown to the live check fails every deployment after it has gone live.
    recorded = re.findall(r'^\s+root / "([^"/]+)",$', workflow, re.MULTILINE)
    accepted = re.search(r"path in \(([^)]*)\)", workflow)
    assert accepted and sorted(recorded) == sorted(re.findall(r'"([^"]+)"', accepted.group(1)))
    # The PR check that fetches live data uses the same retry, so one Open-Meteo stall does not block a merge.
    quality = (ROOT / ".github" / "workflows" / "quality.yml").read_text(encoding="utf-8")
    assert "for attempt in 1 2 3; do" in quality


def test_pages_saves_every_published_forecast_before_building() -> None:
    workflow = (ROOT / ".github" / "workflows" / "pages.yml").read_text(encoding="utf-8")
    fetch, archive, backup, build = (workflow.index(text) for text in (
        "python run_all.py --mode api --require-api", "run: python -m src.forecast_archive", "name: forecast-history", "npm run build"))
    assert fetch < archive < backup < build
    assert '"forecast-history.json") in files' in workflow


def _workflow_files() -> list[Path]:
    return sorted((ROOT / ".github" / "workflows").glob("*.yml"))


def test_every_workflow_action_is_pinned_to_a_full_commit_sha() -> None:
    """SECURITY.md promises immutable action revisions; a tag like @v4 can be moved by its owner."""
    import re

    uses = re.compile(r"^\s*-?\s*uses:\s*(\S+)", re.MULTILINE)
    unpinned: list[str] = []
    for workflow in _workflow_files():
        for reference in uses.findall(workflow.read_text(encoding="utf-8")):
            if reference.startswith("./"):
                continue
            if not re.fullmatch(r"[\w.-]+/[\w./-]+@[0-9a-f]{40}", reference):
                unpinned.append(f"{workflow.name}: {reference}")
    assert not unpinned, unpinned


def test_workflows_default_to_read_only_token_and_only_deploy_can_write_pages() -> None:
    """SECURITY.md promises read-only repository permissions."""
    import re

    for workflow in _workflow_files():
        text = workflow.read_text(encoding="utf-8")
        top_level = re.search(r"^permissions:[ \t]*\r?\n((?:[ \t]+\S.*\r?\n)+)", text, re.MULTILINE)
        assert top_level, f"{workflow.name} must declare top-level permissions"
        assert top_level.group(1).split() == ["contents:", "read"], workflow.name
        assert "write-all" not in text and "permissions: write" not in text, workflow.name
        for write in re.findall(r"^\s+(\w[\w-]*):\s*write\s*$", text, re.MULTILINE):
            assert workflow.name == "pages.yml" and write in {"pages", "id-token"}, f"{workflow.name}: {write}: write"
