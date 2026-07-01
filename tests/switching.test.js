"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

const { switchToKiro, switchToClaude } = require("../src/providers");
const { isolatedEnv, FakeEnv } = require("./helpers");

test("switch to kiro sets env and records state", async () => {
  const env = isolatedEnv();
  try {
    const fakeEnv = new FakeEnv();
    const changes = await switchToKiro({
      paths: env.paths,
      envManager: fakeEnv,
      assumeYes: true,
      isReachable: async () => true,
      processesRunning: () => [],
    });

    assert.strictEqual(fakeEnv.values.ANTHROPIC_BASE_URL, "http://127.0.0.1:9000");
    assert.strictEqual(fakeEnv.values.ANTHROPIC_API_KEY, "anything");
    assert.ok(changes.some((c) => c.includes("active provider")));

    const state = JSON.parse(fs.readFileSync(env.paths.stateFile, "utf8"));
    assert.strictEqual(state.active_provider, "kiro");
  } finally {
    env.restore();
  }
});

test("switch to kiro refuses when gateway unreachable", async () => {
  const env = isolatedEnv();
  try {
    const fakeEnv = new FakeEnv();
    await assert.rejects(
      switchToKiro({
        paths: env.paths,
        envManager: fakeEnv,
        assumeYes: true,
        isReachable: async () => false,
        processesRunning: () => [],
      }),
      /not reachable/
    );
    assert.deepStrictEqual(fakeEnv.values, {});
  } finally {
    env.restore();
  }
});

test("switch to claude restores original backup and unsets env", async () => {
  const env = isolatedEnv();
  try {
    const fakeEnv = new FakeEnv();
    fakeEnv.values.ANTHROPIC_BASE_URL = "http://127.0.0.1:9000";
    fakeEnv.values.ANTHROPIC_API_KEY = "anything";

    const original = path.join(env.paths.backups, "20200101T000000Z-original");
    fs.mkdirSync(original, { recursive: true });
    fs.writeFileSync(
      path.join(original, "manifest.json"),
      JSON.stringify({ kind: "original", entries: [] }),
      "utf8"
    );

    await switchToClaude({
      paths: env.paths,
      envManager: fakeEnv,
      assumeYes: true,
      processesRunning: () => [],
    });

    assert.ok(!("ANTHROPIC_BASE_URL" in fakeEnv.values));
    assert.ok(!("ANTHROPIC_API_KEY" in fakeEnv.values));

    const state = JSON.parse(fs.readFileSync(env.paths.stateFile, "utf8"));
    assert.strictEqual(state.active_provider, "claude");
  } finally {
    env.restore();
  }
});

test("switch to claude fails without an original backup", async () => {
  const env = isolatedEnv();
  try {
    await assert.rejects(
      switchToClaude({
        paths: env.paths,
        envManager: new FakeEnv(),
        assumeYes: true,
        processesRunning: () => [],
      }),
      /No original backup/
    );
  } finally {
    env.restore();
  }
});
