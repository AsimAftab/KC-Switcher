"use strict";

// Timestamped backup and restore support.
//
// Each backup is a directory `<UTC-timestamp>-<kind>` containing a manifest.json
// plus a `path-N` capture for every discovered path that existed. Kinds:
//   original    - baseline captured once and never overwritten.
//   manual      - user-requested snapshot.
//   pre-restore - safety copy taken automatically before any restore.

const fs = require("fs");
const path = require("path");
const { appPaths, discoverClaudePaths } = require("./config");
const { log } = require("./logging");

const MANIFEST = "manifest.json";

function timestamp() {
  // 2020-01-01T00:00:00.000Z -> 20200101T000000Z
  return new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function copyPath(source, destination) {
  fs.cpSync(source, destination, { recursive: true });
}

function backupDestination(root, kind) {
  fs.mkdirSync(root, { recursive: true });
  const base = path.join(root, `${timestamp()}-${kind}`);
  if (!fs.existsSync(base)) return base;
  for (let index = 1; index < 1000; index += 1) {
    const candidate = `${base}-${index}`;
    if (!fs.existsSync(candidate)) return candidate;
  }
  throw new Error("Could not allocate a unique backup directory name.");
}

function loadManifest(backupDir) {
  return JSON.parse(fs.readFileSync(path.join(backupDir, MANIFEST), "utf8"));
}

function listBackups(paths = appPaths()) {
  if (!fs.existsSync(paths.backups)) return [];
  return fs
    .readdirSync(paths.backups)
    .map((name) => path.join(paths.backups, name))
    .filter((p) => {
      try {
        return fs.statSync(p).isDirectory() && fs.existsSync(path.join(p, MANIFEST));
      } catch (err) {
        return false;
      }
    })
    .sort((a, b) => path.basename(a).localeCompare(path.basename(b)));
}

function mostRecentBackup(paths = appPaths()) {
  const backups = listBackups(paths);
  return backups.length ? backups[backups.length - 1] : null;
}

function originalBackup(paths = appPaths()) {
  for (const backup of listBackups(paths)) {
    if (loadManifest(backup).kind === "original") return backup;
  }
  return null;
}

// Create a timestamped backup of discovered Claude paths.
function createBackup({ kind = "manual", paths = appPaths(), discovered = null, dryRun = false } = {}) {
  const discoveredPaths = discovered !== null ? discovered : discoverClaudePaths();
  const backupDir = backupDestination(paths.backups, kind);

  log.info(`Creating ${kind} backup at ${backupDir}`);
  if (dryRun) return { path: backupDir, created: false, reason: "dry-run" };

  const tmpDir = path.join(path.dirname(backupDir), `.${path.basename(backupDir)}.tmp`);
  if (fs.existsSync(tmpDir)) fs.rmSync(tmpDir, { recursive: true, force: true });
  fs.mkdirSync(tmpDir, { recursive: true });

  const entries = [];
  try {
    discoveredPaths.forEach((item, index) => {
      const captureName = `path-${index}`;
      const capturePath = path.join(tmpDir, captureName);
      const existed = fs.existsSync(item.path);
      let type = "missing";
      if (existed) {
        log.debug(`Backing up ${item.path}`);
        type = fs.statSync(item.path).isDirectory() ? "directory" : "file";
        copyPath(item.path, capturePath);
      }
      entries.push({
        path: item.path,
        reason: item.reason,
        existed,
        type,
        capture: existed ? captureName : null,
      });
    });

    const manifest = { created_at: new Date().toISOString(), kind, entries };
    fs.writeFileSync(path.join(tmpDir, MANIFEST), JSON.stringify(manifest, null, 2), "utf8");
    fs.renameSync(tmpDir, backupDir);
  } catch (err) {
    if (fs.existsSync(tmpDir)) fs.rmSync(tmpDir, { recursive: true, force: true });
    throw err;
  }

  return { path: backupDir, created: true, reason: kind };
}

// Create the original backup once, preserving the subscription baseline.
function ensureOriginalBackup({ paths = appPaths(), dryRun = false } = {}) {
  const existing = originalBackup(paths);
  if (existing) {
    log.info(`Original backup already exists at ${existing}`);
    return { path: existing, created: false, reason: "already-exists" };
  }
  return createBackup({ kind: "original", paths, dryRun });
}

// Restore a backup manifest. Existing paths are captured in a safety backup
// first; directory restores stage into a temp path and roll back best-effort to
// avoid leaving partial state.
function restoreBackup(backupDir, { createSafetyBackup = true, paths = appPaths(), dryRun = false } = {}) {
  if (!fs.existsSync(path.join(backupDir, MANIFEST))) {
    throw new Error(`No manifest found in backup: ${backupDir}`);
  }

  if (createSafetyBackup) {
    createBackup({ kind: "pre-restore", paths, dryRun });
  }

  const manifest = loadManifest(backupDir);
  for (const entry of manifest.entries || []) {
    const destination = entry.path;
    const source = entry.capture ? path.join(backupDir, entry.capture) : null;

    log.info(`Restoring ${destination}`);
    if (dryRun) continue;

    fs.mkdirSync(path.dirname(destination), { recursive: true });
    const stamp = timestamp();
    const dir = path.dirname(destination);
    const name = path.basename(destination);
    const stash = path.join(dir, `.${name}.restore-stash-${stamp}`);
    const staged = path.join(dir, `.${name}.restore-stage-${stamp}`);

    try {
      if (fs.existsSync(destination)) fs.renameSync(destination, stash);
      if (source && fs.existsSync(source)) {
        copyPath(source, staged);
        fs.renameSync(staged, destination);
      }
      if (fs.existsSync(stash)) fs.rmSync(stash, { recursive: true, force: true });
    } catch (err) {
      if (fs.existsSync(staged)) fs.rmSync(staged, { recursive: true, force: true });
      if (!fs.existsSync(destination) && fs.existsSync(stash)) fs.renameSync(stash, destination);
      throw err;
    }
  }
}

module.exports = {
  MANIFEST,
  timestamp,
  listBackups,
  mostRecentBackup,
  originalBackup,
  loadManifest,
  createBackup,
  ensureOriginalBackup,
  restoreBackup,
};
