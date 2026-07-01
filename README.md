# claude-provider-switch

`claude-provider-switch` is a cross-platform CLI utility for switching Claude Code between:

- **Claude Subscription**: the normal Claude Code login/subscription flow.
- **Kiro Gateway**: a local Anthropic-compatible gateway at `http://127.0.0.1:9000`.

The tool does not assume Claude Code's private configuration format. It dynamically discovers likely Claude configuration and authentication files, creates timestamped backups with manifests, and restores from those backups when switching back.

## Project Structure

```text
claude-provider-switch/
  pyproject.toml
  README.md
  src/claude_provider_switch/
    backup.py          # timestamped backup and restore logic
    cli.py             # argparse command interface
    config.py          # Claude config discovery and app state paths
    env.py             # user environment variable management
    gateway.py         # Kiro gateway health checks
    logging_utils.py   # colored logging setup
    process.py         # Claude Code process detection
    providers.py       # switching orchestration
  tests/
    test_backup_restore.py
    test_config_discovery.py
    test_switching.py
```

## Installation

From this repository:

```powershell
python -m pip install -e .
```

Then verify:

```powershell
claude-provider-switch status
```

On Windows, persistent user environment variables are written to the current user's environment registry key. New terminals and newly started Claude Code processes will see the changes. Already-running shells cannot have their environment changed by a child process.

## Usage

Switch to Kiro:

```powershell
claude-provider-switch use kiro
```

Switch back to Claude subscription:

```powershell
claude-provider-switch use claude
```

Show status:

```powershell
claude-provider-switch status
```

Create a manual backup:

```powershell
claude-provider-switch backup
```

Restore the most recent backup:

```powershell
claude-provider-switch restore
```

Dry run:

```powershell
claude-provider-switch --dry-run use kiro
claude-provider-switch --dry-run restore
```

Verbose logging:

```powershell
claude-provider-switch --verbose status
```

Skip confirmation prompts:

```powershell
claude-provider-switch --yes restore
```

## What Changes

`use kiro`:

- Verifies `http://127.0.0.1:9000` is reachable.
- Creates an original backup if one does not already exist.
- Sets:
  - `ANTHROPIC_BASE_URL=http://127.0.0.1:9000`
  - `ANTHROPIC_API_KEY=anything`
- Records active provider state as `kiro`.

`use claude`:

- Creates a safety backup of the current state.
- Restores the original Claude configuration backup.
- Removes:
  - `ANTHROPIC_BASE_URL`
  - `ANTHROPIC_API_KEY`
- Records active provider state as `claude`.

## Backup Location

Backups are stored outside Claude's own config directory:

- Windows: `%APPDATA%\claude-provider-switch\backups`
- Linux/macOS: `~/.config/claude-provider-switch/backups`

Each backup contains a `manifest.json` describing every discovered path, whether it existed, and where it was captured.

## Claude Configuration Discovery

The tool scans common locations without requiring them to exist:

- `~/.claude`
- `~/.claude.json`
- `~/.config/claude`
- `%APPDATA%\Claude`
- `%APPDATA%\claude`
- `%LOCALAPPDATA%\Claude`
- `%LOCALAPPDATA%\claude`

It also includes Claude-related files under those directories when present. Missing files are recorded gracefully in the backup manifest.

## Tests

Run:

```powershell
python -m pytest
```

The unit tests use temporary home/config directories and do not touch your real Claude configuration.

## Notes

- The tool preserves data before destructive restore operations by creating a safety backup.
- Environment-variable changes affect new processes, not already-running Claude Code sessions.
- Gateway switching is intentionally provider-based, so additional providers such as OpenRouter, LiteLLM, or local proxies can be added by implementing another provider profile.
