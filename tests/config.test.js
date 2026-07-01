"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

const { discoverClaudePaths, saveState, loadState } = require("../src/config");
const { isolatedEnv } = require("./helpers");

test("discoverClaudePaths only returns paths that exist", () => {
  const env = isolatedEnv();
  try {
    assert.deepStrictEqual(discoverClaudePaths(env.home), []);

    fs.mkdirSync(path.join(env.home, ".claude"), { recursive: true });
    const found = discoverClaudePaths(env.home);
    assert.ok(found.some((d) => d.path.endsWith(".claude")));
  } finally {
    env.restore();
  }
});

test("state round-trips and defaults when missing", () => {
  const env = isolatedEnv();
  try {
    assert.deepStrictEqual(loadState(env.paths), { active_provider: "unknown" });
    saveState({ active_provider: "kiro" }, env.paths);
    assert.strictEqual(loadState(env.paths).active_provider, "kiro");
  } finally {
    env.restore();
  }
});
