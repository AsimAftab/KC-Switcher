"""Provider switching orchestration."""

from __future__ import annotations

import logging
from dataclasses import dataclass

from .backup import ensure_original_backup, original_backup, restore_backup
from .config import AppPaths, app_paths, save_state
from .env import GATEWAY_ENV, EnvironmentManager
from .gateway import is_gateway_reachable
from .process import claude_processes_running

LOG = logging.getLogger(__name__)


@dataclass(frozen=True)
class ProviderProfile:
    name: str
    display_name: str
    env: dict[str, str]


KIRO = ProviderProfile(name="kiro", display_name="Kiro Gateway", env=GATEWAY_ENV)
CLAUDE = ProviderProfile(name="claude", display_name="Claude Subscription", env={})


def warn_if_claude_running(*, assume_yes: bool = False) -> None:
    processes = claude_processes_running()
    if not processes:
        return
    LOG.warning("Claude Code appears to be running. Restart it after switching providers.")
    if assume_yes:
        return
    answer = input("Claude Code may be running. Continue anyway? [y/N] ").strip().lower()
    if answer not in {"y", "yes"}:
        raise RuntimeError("Aborted because Claude Code is running.")


def switch_to_kiro(
    *,
    paths: AppPaths | None = None,
    env_manager: EnvironmentManager | None = None,
    dry_run: bool = False,
    assume_yes: bool = False,
) -> list[str]:
    """Switch Claude Code to the local Kiro gateway."""

    resolved_paths = paths or app_paths()
    manager = env_manager or EnvironmentManager()

    if not is_gateway_reachable(KIRO.env["ANTHROPIC_BASE_URL"]):
        raise RuntimeError("Kiro gateway is not reachable at http://127.0.0.1:9000. No changes were made.")

    warn_if_claude_running(assume_yes=assume_yes)
    backup = ensure_original_backup(paths=resolved_paths, dry_run=dry_run)

    changes = [f"backup: {backup.path} ({backup.reason})"]
    for key, value in KIRO.env.items():
        manager.set_user(key, value, dry_run=dry_run)
        changes.append(f"set {key}")

    save_state({"active_provider": KIRO.name}, paths=resolved_paths, dry_run=dry_run)
    changes.append("active provider recorded as kiro")
    return changes


def switch_to_claude(
    *,
    paths: AppPaths | None = None,
    env_manager: EnvironmentManager | None = None,
    dry_run: bool = False,
    assume_yes: bool = False,
) -> list[str]:
    """Restore Claude Code's original subscription configuration."""

    resolved_paths = paths or app_paths()
    manager = env_manager or EnvironmentManager()
    warn_if_claude_running(assume_yes=assume_yes)

    backup = original_backup(resolved_paths)
    if not backup:
        raise RuntimeError("No original backup exists. Run `claude-provider-switch backup` before restoring.")

    restore_backup(backup, create_safety_backup=True, paths=resolved_paths, dry_run=dry_run)
    changes = [f"restored original backup: {backup}"]

    for key in GATEWAY_ENV:
        manager.unset_user(key, dry_run=dry_run)
        changes.append(f"removed {key}")

    save_state({"active_provider": CLAUDE.name}, paths=resolved_paths, dry_run=dry_run)
    changes.append("active provider recorded as claude")
    return changes
