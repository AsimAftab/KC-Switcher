from claude_provider_switch.backup import create_backup, restore_backup
from claude_provider_switch.config import AppPaths, DiscoveredPath


def test_backup_and_restore_file(tmp_path):
    state = tmp_path / "state"
    app_paths = AppPaths(root=state, backups=state / "backups", state_file=state / "state.json")
    config = tmp_path / ".claude.json"
    config.write_text('{"mode":"claude"}', encoding="utf-8")

    result = create_backup(
        kind="manual",
        paths=app_paths,
        discovered=[DiscoveredPath(config, "test config")],
    )
    config.write_text('{"mode":"kiro"}', encoding="utf-8")

    restore_backup(result.path, paths=app_paths, create_safety_backup=False)

    assert config.read_text(encoding="utf-8") == '{"mode":"claude"}'


def test_restore_removes_path_that_did_not_exist_in_backup(tmp_path):
    state = tmp_path / "state"
    app_paths = AppPaths(root=state, backups=state / "backups", state_file=state / "state.json")
    config = tmp_path / ".claude.json"

    result = create_backup(
        kind="manual",
        paths=app_paths,
        discovered=[DiscoveredPath(config, "missing at backup time")],
    )
    config.write_text("new", encoding="utf-8")

    restore_backup(result.path, paths=app_paths, create_safety_backup=True)

    assert not config.exists()
