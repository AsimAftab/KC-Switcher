from pathlib import Path

from claude_provider_switch.config import discover_claude_paths


def test_discovers_existing_claude_paths(tmp_path, monkeypatch):
    home = tmp_path / "home"
    home.mkdir()
    (home / ".claude").mkdir()
    (home / ".claude.json").write_text("{}", encoding="utf-8")

    appdata = tmp_path / "appdata"
    appdata.mkdir()
    (appdata / "Claude").mkdir()
    monkeypatch.setenv("APPDATA", str(appdata))
    monkeypatch.delenv("LOCALAPPDATA", raising=False)

    paths = {item.path for item in discover_claude_paths(home)}

    assert (home / ".claude").resolve(strict=False) in paths
    assert (home / ".claude.json").resolve(strict=False) in paths
    assert (appdata / "Claude").resolve(strict=False) in paths


def test_missing_paths_are_ignored(tmp_path, monkeypatch):
    monkeypatch.delenv("APPDATA", raising=False)
    monkeypatch.delenv("LOCALAPPDATA", raising=False)

    assert discover_claude_paths(tmp_path) == []
