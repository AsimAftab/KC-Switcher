"use strict";

// Claude configuration discovery and switcher app-state paths.
//
// Two path domains are kept strictly separate:
//   - discoverClaudePaths(): where *Claude Code* keeps its config/auth.
//   - appPaths(): where *this tool* keeps its backups and state.

const os = require("os");
const path = require("path");
const fs = require("fs");

const STATE_FILE = "state.json";

function appPaths() {
  let base;
  if (process.platform === "win32") {
    base = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
  } else {
    base = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
  }
  const root = path.join(base, "kc-switcher");
  return {
    root,
    backups: path.join(root, "backups"),
    stateFile: path.join(root, STATE_FILE),
  };
}

function candidatePaths(home) {
  const out = [
    { path: path.join(home, ".claude"), reason: "Claude Code home directory" },
    { path: path.join(home, ".claude.json"), reason: "Claude Code JSON configuration" },
    { path: path.join(home, ".config", "claude"), reason: "Claude config directory" },
  ];

  if (process.env.APPDATA) {
    out.push({ path: path.join(process.env.APPDATA, "Claude"), reason: "Windows roaming Claude directory" });
    out.push({ path: path.join(process.env.APPDATA, "claude"), reason: "Windows roaming claude directory" });
  }
  if (process.env.LOCALAPPDATA) {
    out.push({ path: path.join(process.env.LOCALAPPDATA, "Claude"), reason: "Windows local Claude directory" });
    out.push({ path: path.join(process.env.LOCALAPPDATA, "claude"), reason: "Windows local claude directory" });
  }
  return out;
}

// Discover existing Claude configuration/authentication paths. Records likely
// top-level locations only; backups copy directories recursively, preserving
// any auth files without needing to know Claude Code's internal schema.
function discoverClaudePaths(home = os.homedir()) {
  const seen = new Set();
  const discovered = [];
  for (const candidate of candidatePaths(home)) {
    const resolved = path.resolve(candidate.path);
    if (seen.has(resolved)) continue;
    seen.add(resolved);
    if (fs.existsSync(resolved)) {
      discovered.push({ path: resolved, reason: candidate.reason });
    }
  }
  return discovered;
}

// Load switcher state, returning defaults when absent or malformed.
function loadState(paths = appPaths()) {
  if (!fs.existsSync(paths.stateFile)) return { active_provider: "unknown" };
  try {
    return JSON.parse(fs.readFileSync(paths.stateFile, "utf8"));
  } catch (err) {
    return { active_provider: "unknown" };
  }
}

// Persist switcher state using an atomic replace.
function saveState(state, paths = appPaths(), dryRun = false) {
  if (dryRun) return;
  fs.mkdirSync(paths.root, { recursive: true });
  const tmp = `${paths.stateFile}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), "utf8");
  fs.renameSync(tmp, paths.stateFile);
}

module.exports = { STATE_FILE, appPaths, discoverClaudePaths, loadState, saveState };
