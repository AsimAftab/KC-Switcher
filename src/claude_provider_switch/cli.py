"""Command-line interface for claude-provider-switch."""

from __future__ import annotations

import argparse
import logging
import sys

from .backup import create_backup, list_backups, most_recent_backup, restore_backup
from .config import app_paths, discover_claude_paths, load_state
from .env import GATEWAY_ENV, EnvironmentManager
from .gateway import is_gateway_reachable
from .logging_utils import configure_logging
from .providers import switch_to_claude, switch_to_kiro

LOG = logging.getLogger(__name__)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="claude-provider-switch",
        description="Switch Claude Code between Claude Subscription and Kiro Gateway.",
    )
    parser.add_argument("--dry-run", action="store_true", help="Show what would change without writing anything.")
    parser.add_argument("--verbose", action="store_true", help="Enable debug logging.")
    parser.add_argument("--no-color", action="store_true", help="Disable colored terminal output.")
    parser.add_argument("--yes", action="store_true", help="Assume yes for confirmation prompts.")

    subcommands = parser.add_subparsers(dest="command", required=True)

    use = subcommands.add_parser("use", help="Switch active provider.")
    use.add_argument("provider", choices=["kiro", "claude"])

    subcommands.add_parser("status", help="Display current provider status.")
    subcommands.add_parser("backup", help="Create a manual backup.")
    subcommands.add_parser("restore", help="Restore the most recent backup.")
    return parser


def command_status() -> int:
    paths = app_paths()
    state = load_state(paths)
    manager = EnvironmentManager()
    discovered = discover_claude_paths()
    backups = list_backups(paths)
    base_url = manager.get("ANTHROPIC_BASE_URL")
    api_key = manager.get("ANTHROPIC_API_KEY")
    gateway_reachable = is_gateway_reachable(GATEWAY_ENV["ANTHROPIC_BASE_URL"])

    auth_mode = "gateway env vars" if base_url else "claude login/subscription or unknown"
    print(f"Active provider: {state.get('active_provider', 'unknown')}")
    print(f"ANTHROPIC_BASE_URL: {base_url or '<unset>'}")
    print(f"ANTHROPIC_API_KEY set: {'yes' if api_key else 'no'}")
    print(f"Kiro gateway reachable: {'yes' if gateway_reachable else 'no'}")
    print(f"Backups exist: {'yes' if backups else 'no'}")
    print(f"Backup path: {paths.backups}")
    print("Claude configuration paths:")
    if discovered:
        for item in discovered:
            print(f"  - {item.path} ({item.reason})")
    else:
        print("  - <none detected>")
    print(f"Current authentication mode: {auth_mode}")
    return 0


def command_backup(dry_run: bool) -> int:
    result = create_backup(kind="manual", dry_run=dry_run)
    verb = "Would create" if dry_run else "Created"
    print(f"{verb} backup: {result.path}")
    return 0


def command_restore(dry_run: bool, assume_yes: bool) -> int:
    backup = most_recent_backup()
    if not backup:
        raise RuntimeError("No backups exist.")
    if not assume_yes:
        answer = input(f"Restore most recent backup {backup}? [y/N] ").strip().lower()
        if answer not in {"y", "yes"}:
            print("Restore cancelled.")
            return 1
    restore_backup(backup, create_safety_backup=True, dry_run=dry_run)
    print(f"{'Would restore' if dry_run else 'Restored'} backup: {backup}")
    return 0


def command_use(provider: str, dry_run: bool, assume_yes: bool) -> int:
    if provider == "kiro":
        changes = switch_to_kiro(dry_run=dry_run, assume_yes=assume_yes)
    else:
        changes = switch_to_claude(dry_run=dry_run, assume_yes=assume_yes)

    print(f"{'Would switch' if dry_run else 'Switched'} to {provider}.")
    for change in changes:
        print(f"  - {change}")
    if provider == "kiro":
        print("Restart Claude Code so it inherits the gateway environment variables.")
    else:
        print("Restart Claude Code so it uses the restored Claude subscription configuration.")
    return 0


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    configure_logging(verbose=args.verbose, color=not args.no_color)

    try:
        if args.command == "status":
            return command_status()
        if args.command == "backup":
            return command_backup(args.dry_run)
        if args.command == "restore":
            return command_restore(args.dry_run, args.yes)
        if args.command == "use":
            return command_use(args.provider, args.dry_run, args.yes)
    except KeyboardInterrupt:
        print("Aborted.", file=sys.stderr)
        return 130
    except Exception as exc:
        LOG.error("%s", exc)
        if args.verbose:
            LOG.debug("Failure details", exc_info=True)
        return 1

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
