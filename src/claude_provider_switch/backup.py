"""Timestamped backup and restore support."""

from __future__ import annotations

import json
import logging
import shutil
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

from .config import AppPaths, DiscoveredPath, app_paths, discover_claude_paths

LOG = logging.getLogger(__name__)
MANIFEST = "manifest.json"


@dataclass(frozen=True)
class BackupResult:
    path: Path
    created: bool
    reason: str


def timestamp() -> str:
    return datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")


def _backup_destination(root: Path, kind: str) -> Path:
    """Return a timestamped backup path, adding a suffix on rare collisions."""

    base = root / f"{timestamp()}-{kind}"
    if not base.exists():
        return base

    for index in range(1, 1000):
        candidate = root / f"{base.name}-{index}"
        if not candidate.exists():
            return candidate
    raise RuntimeError("Could not allocate a unique backup directory name.")


def list_backups(paths: AppPaths | None = None) -> list[Path]:
    resolved = paths or app_paths()
    if not resolved.backups.exists():
        return []
    return sorted(
        [p for p in resolved.backups.iterdir() if p.is_dir() and (p / MANIFEST).exists()],
        key=lambda p: p.name,
    )


def most_recent_backup(paths: AppPaths | None = None) -> Path | None:
    backups = list_backups(paths)
    return backups[-1] if backups else None


def original_backup(paths: AppPaths | None = None) -> Path | None:
    for backup in list_backups(paths):
        manifest = load_manifest(backup)
        if manifest.get("kind") == "original":
            return backup
    return None


def load_manifest(backup_dir: Path) -> dict:
    return json.loads((backup_dir / MANIFEST).read_text(encoding="utf-8"))


def _copy_path(source: Path, destination: Path) -> None:
    if source.is_dir():
        shutil.copytree(source, destination, copy_function=shutil.copy2, symlinks=True)
    else:
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, destination)


def create_backup(
    *,
    kind: str = "manual",
    paths: AppPaths | None = None,
    discovered: list[DiscoveredPath] | None = None,
    dry_run: bool = False,
) -> BackupResult:
    """Create a timestamped backup of discovered Claude paths."""

    resolved_paths = paths or app_paths()
    discovered_paths = discovered if discovered is not None else discover_claude_paths()
    backup_dir = _backup_destination(resolved_paths.backups, kind)

    LOG.info("Creating %s backup at %s", kind, backup_dir)
    if dry_run:
        return BackupResult(path=backup_dir, created=False, reason="dry-run")

    tmp_dir = backup_dir.with_name(f".{backup_dir.name}.tmp")
    if tmp_dir.exists():
        shutil.rmtree(tmp_dir)
    tmp_dir.mkdir(parents=True, exist_ok=False)

    manifest_entries = []
    try:
        for index, item in enumerate(discovered_paths):
            capture_name = f"path-{index}"
            capture_path = tmp_dir / capture_name
            existed = item.path.exists()
            if existed:
                LOG.debug("Backing up %s", item.path)
                _copy_path(item.path, capture_path)
            manifest_entries.append(
                {
                    "path": str(item.path),
                    "reason": item.reason,
                    "existed": existed,
                    "type": "directory" if item.path.is_dir() else "file" if existed else "missing",
                    "capture": capture_name if existed else None,
                }
            )

        manifest = {
            "created_at": datetime.now(timezone.utc).isoformat(),
            "kind": kind,
            "entries": manifest_entries,
        }
        (tmp_dir / MANIFEST).write_text(json.dumps(manifest, indent=2), encoding="utf-8")
        tmp_dir.rename(backup_dir)
    except Exception:
        if tmp_dir.exists():
            shutil.rmtree(tmp_dir, ignore_errors=True)
        raise

    return BackupResult(path=backup_dir, created=True, reason=kind)


def ensure_original_backup(paths: AppPaths | None = None, dry_run: bool = False) -> BackupResult:
    """Create the original backup once, preserving the subscription baseline."""

    existing = original_backup(paths)
    if existing:
        LOG.info("Original backup already exists at %s", existing)
        return BackupResult(path=existing, created=False, reason="already-exists")
    return create_backup(kind="original", paths=paths, dry_run=dry_run)


def restore_backup(
    backup_dir: Path,
    *,
    create_safety_backup: bool = True,
    paths: AppPaths | None = None,
    dry_run: bool = False,
) -> None:
    """Restore a backup manifest.

    Existing paths are first captured in a safety backup. Directory restores use
    a staging path and rollback best effort to avoid leaving partial state.
    """

    if not (backup_dir / MANIFEST).exists():
        raise FileNotFoundError(f"No manifest found in backup: {backup_dir}")

    if create_safety_backup:
        create_backup(kind="pre-restore", paths=paths, dry_run=dry_run)

    manifest = load_manifest(backup_dir)
    for entry in manifest.get("entries", []):
        destination = Path(entry["path"])
        capture = entry.get("capture")
        source = backup_dir / capture if capture else None

        LOG.info("Restoring %s", destination)
        if dry_run:
            continue

        destination.parent.mkdir(parents=True, exist_ok=True)
        current_stash = destination.with_name(f".{destination.name}.restore-stash-{timestamp()}")
        staged = destination.with_name(f".{destination.name}.restore-stage-{timestamp()}")

        try:
            if destination.exists():
                destination.replace(current_stash) if destination.is_file() else shutil.move(str(destination), str(current_stash))

            if source and source.exists():
                _copy_path(source, staged)
                staged.replace(destination) if staged.is_file() else shutil.move(str(staged), str(destination))

            if current_stash.exists():
                shutil.rmtree(current_stash) if current_stash.is_dir() else current_stash.unlink()
        except Exception:
            if staged.exists():
                shutil.rmtree(staged) if staged.is_dir() else staged.unlink()
            if not destination.exists() and current_stash.exists():
                shutil.move(str(current_stash), str(destination))
            raise
