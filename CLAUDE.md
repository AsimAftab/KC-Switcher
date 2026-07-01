# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

`kc-switcher` is a Node.js CLI (published to run via `npx kc-switcher`) that flips Claude Code between the normal Claude subscription login and a local Anthropic-compatible **Kiro gateway** (`http://127.0.0.1:9000`). It does this without knowing Claude Code's private config schema: it discovers likely config/auth paths, backs them up recursively with a manifest, and toggles the `ANTHROPIC_BASE_URL` / `ANTHROPIC_API_KEY` user environment variables.

This was ported from an earlier Python package; the codebase is now Node-only.

## Commands

```bash
npm test                                  # run the whole node:test suite
node --test tests/switching.test.js       # run one test file
node bin/kc-switcher.js <command>         # run the CLI from source
npx kc-switcher <command>                 # run as an end user
```

Requires **Node >= 16.7** (uses `fs.cpSync`). There are **no runtime dependencies** — stdlib only (`fs`, `path`, `os`, `child_process`, `http`/`https`, `readline`). Keep it that way.

## Architecture

`bin/kc-switcher.js` is a thin launcher into `src/cli.js`, which parses args (hand-rolled, no arg library) and dispatches to command handlers. The actual switch is orchestrated in `src/providers.js` (`switchToKiro` / `switchToClaude`), composing four decoupled concerns:

- **`src/config.js`** — two path domains kept strictly separate: `discoverClaudePaths()` finds *Claude's* config/auth locations (`~/.claude`, `~/.claude.json`, `%APPDATA%\Claude`, …); `appPaths()` returns *this tool's own* state dir (`%APPDATA%\kc-switcher` or `~/.config/kc-switcher`) holding backups and `state.json`. State is read/written via `loadState`/`saveState` (atomic temp-file rename).
- **`src/backup.js`** — timestamped backups (`YYYYMMDDTHHMMSSZ-<kind>`) each containing `manifest.json`. Kinds: `original` (baseline captured once, never overwritten — `ensureOriginalBackup`), `manual`, `pre-restore` (safety copy taken before any restore). Backups build in a `.tmp` dir then atomically rename; restores stage into temp paths and roll back on failure to avoid partial state.
- **`src/env.js`** — `EnvironmentManager` persists user env vars. On Windows it writes `HKCU\Environment` via the `reg` command and broadcasts `WM_SETTINGCHANGE` (through a `powershell` one-liner) so new processes see it. On POSIX it only mutates the in-process value and warns — **persistent POSIX writes are intentionally not implemented**. `GATEWAY_ENV` is the single source of truth for the Kiro variables.
- **`src/gateway.js`** / **`src/process.js`** — pure preflight checks: is the gateway reachable (async HTTP probe of `/v1/models` then `/`), and is Claude Code currently running (best-effort `tasklist`/`ps` scan).

`src/logging.js` writes all log lines to **stderr** so command output on stdout stays clean/pipeable.

Key invariants when editing:
- Every mutating operation threads `dryRun` end-to-end (no writes when true) and returns/prints a list of human-readable change strings.
- The `original` backup is the recovery anchor — `switchToClaude` refuses to run without it. Don't add code paths that overwrite or skip it.
- The switch functions (`switchToKiro`/`switchToClaude`) take injected dependencies via an options object (`paths`, `envManager`, `isReachable`, `processesRunning`, `confirm`) — this is how tests substitute fakes. Preserve that seam instead of calling module singletons directly.
- To add a provider, register a profile in `PROVIDERS` (or `PLANNED_PROVIDERS`) in `src/providers.js`; the CLI and env logic are provider-agnostic by design.

## Publishing / releases

This is a published npm package (https://www.npmjs.com/package/kc-switcher), owned by npm user `asimaftab`; GitHub remote is `AsimAftab/KC-Switcher`. npm versions are immutable — never re-publish the same version. Release flow:

```bash
npm test
npm version patch          # or minor/major — commits + creates vX.Y.Z tag
git push --follow-tags
npm publish                # already public
```

`npm publish` only ships what the `files` field allows (`bin`, `src`, `README.md`) plus `package.json`/`LICENSE`; verify with `npm pack --dry-run`. Auth lives in the user's `~/.npmrc` (`_authToken`), which is gitignored — never commit it. If `npm login` returns `{"message":"Not Found"}`, use `npm login --auth-type=legacy` (the web flow is the culprit).

## Testing notes

Tests use `node:test` + `node:assert`. `tests/helpers.js` provides `isolatedEnv()` (redirects `HOME`/`USERPROFILE`/`APPDATA`/`LOCALAPPDATA`/`XDG_CONFIG_HOME` to a fresh temp dir and returns an `appPaths`-shaped object) and `FakeEnv` (in-memory `EnvironmentManager`). Real Claude config and the real registry are never touched. Follow this pattern — dependency injection via options + `isolatedEnv` — rather than mocking module internals; always call `env.restore()` in a `finally`.
