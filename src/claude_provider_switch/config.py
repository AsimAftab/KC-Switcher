"""Claude configuration discovery and switcher app-state paths."""

from __future__ import annotations

import json
import os
import platform
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable


STATE_FILE = "state.json"


@dataclass(frozen=True)
class DiscoveredPath:
    """A Claude-related path that should be preserved."""

    path: Path
    reason: str


@dataclass(frozen=True)
class AppPaths:
    """Paths used by this utility, separate from Claude Code state."""

    root: Path
    backups: Path
    state_file: Path


def app_paths() -> AppPaths:
    """Return per-user state paths for this utility."""

    if platform.system() == "Windows":
        base = Path(os.environ.get("APPDATA") or Path.home() / "AppData" / "Roaming")
    else:
        base = Path(os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config")

    root = base / "claude-provider-switch"
    return AppPaths(root=root, backups=root / "backups", state_file=root / STATE_FILE)


def _candidate_paths(home: Path) -> Iterable[DiscoveredPath]:
    yield DiscoveredPath(home / ".claude", "Claude Code home directory")
    yield DiscoveredPath(home / ".claude.json", "Claude Code JSON configuration")
    yield DiscoveredPath(home / ".config" / "claude", "Claude config directory")

    appdata = os.environ.get("APPDATA")
    if appdata:
        yield DiscoveredPath(Path(appdata) / "Claude", "Windows roaming Claude directory")
        yield DiscoveredPath(Path(appdata) / "claude", "Windows roaming claude directory")

    localappdata = os.environ.get("LOCALAPPDATA")
    if localappdata:
        yield DiscoveredPath(Path(localappdata) / "Claude", "Windows local Claude directory")
        yield DiscoveredPath(Path(localappdata) / "claude", "Windows local claude directory")


def discover_claude_paths(home: Path | None = None) -> list[DiscoveredPath]:
    """Discover existing Claude configuration/authentication paths.

    The function records likely top-level locations only. Backups copy
    directories recursively, which preserves any auth files without needing to
    know Claude Code's internal schema.
    """

    resolved_home = home or Path.home()
    seen: set[Path] = set()
    discovered: list[DiscoveredPath] = []

    for candidate in _candidate_paths(resolved_home):
        path = candidate.path.expanduser().resolve(strict=False)
        if path in seen:
            continue
        seen.add(path)
        if path.exists():
            discovered.append(DiscoveredPath(path=path, reason=candidate.reason))

    return discovered


def load_state(paths: AppPaths | None = None) -> dict:
    """Load switcher state, returning defaults when absent or malformed."""

    resolved = paths or app_paths()
    if not resolved.state_file.exists():
        return {"active_provider": "unknown"}

    try:
        return json.loads(resolved.state_file.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {"active_provider": "unknown"}


def save_state(state: dict, paths: AppPaths | None = None, dry_run: bool = False) -> None:
    """Persist switcher state using an atomic replace."""

    resolved = paths or app_paths()
    if dry_run:
        return

    resolved.root.mkdir(parents=True, exist_ok=True)
    tmp = resolved.state_file.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(state, indent=2, sort_keys=True), encoding="utf-8")
    tmp.replace(resolved.state_file)
