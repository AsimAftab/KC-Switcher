"""Claude Code process detection."""

from __future__ import annotations

import platform
import subprocess


PROCESS_HINTS = ("claude", "Claude")


def claude_processes_running() -> list[str]:
    """Best-effort process detection without third-party dependencies."""

    if platform.system() == "Windows":
        return _windows_processes()
    return _posix_processes()


def _windows_processes() -> list[str]:
    try:
        result = subprocess.run(
            ["tasklist", "/FO", "CSV", "/NH"],
            check=False,
            capture_output=True,
            text=True,
        )
    except OSError:
        return []

    matches = []
    for line in result.stdout.splitlines():
        lowered = line.lower()
        if "claude" in lowered:
            matches.append(line)
    return matches


def _posix_processes() -> list[str]:
    try:
        result = subprocess.run(["ps", "-ax", "-o", "comm="], check=False, capture_output=True, text=True)
    except OSError:
        return []
    return [line for line in result.stdout.splitlines() if "claude" in line.lower()]
