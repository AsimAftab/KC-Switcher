"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

const { createBackup, restoreBackup, listBackups, originalBackup } = require("../src/backup");
const { isolatedEnv } = require("./helpers");

test("backup captures a discovered file and restore round-trips it", async () => {
  const env = isolatedEnv();
  try {
    const target = path.join(env.home, ".claude.json");
    fs.writeFileSync(target, '{"token":"original"}', "utf8");
    const discovered = [{ path: target, reason: "test config" }];

    const backup = createBackup({ kind: "original", paths: env.paths, discovered });
    assert.ok(backup.created);

    const manifest = JSON.parse(fs.readFileSync(path.join(backup.path, "manifest.json"), "utf8"));
    assert.strictEqual(manifest.entries[0].existed, true);
    assert.strictEqual(manifest.entries[0].type, "file");

    // Mutate, then restore the captured baseline.
    fs.writeFileSync(target, '{"token":"changed"}', "utf8");
    restoreBackup(backup.path, { createSafetyBackup: true, paths: env.paths });

    assert.strictEqual(fs.readFileSync(target, "utf8"), '{"token":"original"}');
    // Safety (pre-restore) backup was created alongside the original.
    assert.ok(listBackups(env.paths).length >= 2);
  } finally {
    env.restore();
  }
});

test("originalBackup finds only the original-kind backup", () => {
  const env = isolatedEnv();
  try {
    createBackup({ kind: "manual", paths: env.paths, discovered: [] });
    const orig = createBackup({ kind: "original", paths: env.paths, discovered: [] });
    assert.strictEqual(originalBackup(env.paths), orig.path);
  } finally {
    env.restore();
  }
});

test("dry-run backup writes nothing", () => {
  const env = isolatedEnv();
  try {
    const result = createBackup({ kind: "manual", paths: env.paths, discovered: [], dryRun: true });
    assert.strictEqual(result.created, false);
    assert.strictEqual(listBackups(env.paths).length, 0);
  } finally {
    env.restore();
  }
});
