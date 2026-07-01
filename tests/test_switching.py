from claude_provider_switch.config import AppPaths
from claude_provider_switch.providers import switch_to_claude, switch_to_kiro


class FakeEnv:
    def __init__(self):
        self.values = {}

    def get(self, name):
        return self.values.get(name)

    def set_user(self, name, value, *, dry_run=False):
        if not dry_run:
            self.values[name] = value

    def unset_user(self, name, *, dry_run=False):
        if not dry_run:
            self.values.pop(name, None)


def test_switch_to_kiro_sets_env_and_state(tmp_path, monkeypatch):
    app_paths = AppPaths(root=tmp_path / "state", backups=tmp_path / "state" / "backups", state_file=tmp_path / "state" / "state.json")
    fake_env = FakeEnv()

    monkeypatch.setattr("claude_provider_switch.providers.is_gateway_reachable", lambda *_: True)
    monkeypatch.setattr("claude_provider_switch.providers.claude_processes_running", lambda: [])
    monkeypatch.setattr("claude_provider_switch.backup.discover_claude_paths", lambda: [])

    changes = switch_to_kiro(paths=app_paths, env_manager=fake_env, assume_yes=True)

    assert fake_env.values["ANTHROPIC_BASE_URL"] == "http://127.0.0.1:9000"
    assert fake_env.values["ANTHROPIC_API_KEY"] == "anything"
    assert any("active provider" in change for change in changes)


def test_switch_to_claude_restores_and_unsets_env(tmp_path, monkeypatch):
    app_paths = AppPaths(root=tmp_path / "state", backups=tmp_path / "state" / "backups", state_file=tmp_path / "state" / "state.json")
    fake_env = FakeEnv()
    fake_env.values["ANTHROPIC_BASE_URL"] = "http://127.0.0.1:9000"
    fake_env.values["ANTHROPIC_API_KEY"] = "anything"

    original = app_paths.backups / "20200101T000000Z-original"
    original.mkdir(parents=True)
    (original / "manifest.json").write_text('{"kind":"original","entries":[]}', encoding="utf-8")

    monkeypatch.setattr("claude_provider_switch.providers.claude_processes_running", lambda: [])

    switch_to_claude(paths=app_paths, env_manager=fake_env, assume_yes=True)

    assert "ANTHROPIC_BASE_URL" not in fake_env.values
    assert "ANTHROPIC_API_KEY" not in fake_env.values
