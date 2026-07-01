"use strict";

// Point HOME / config env vars at a scratch directory so tests never touch the
// real Claude config or the real registry. Returns AppPaths-shaped object.

const os = require("os");
const fs = require("fs");
const path = require("path");

let counter = 0;

function isolatedEnv() {
  counter += 1;
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "kc-switcher-test-"));
  const home = path.join(base, "home");
  fs.mkdirSync(home, { recursive: true });

  const saved = {};
  const set = (name, value) => {
    saved[name] = process.env[name];
    process.env[name] = value;
  };
  set("HOME", home);
  set("USERPROFILE", home);
  set("APPDATA", path.join(base, "appdata"));
  set("LOCALAPPDATA", path.join(base, "localappdata"));
  set("XDG_CONFIG_HOME", path.join(base, "config"));

  const root = path.join(base, "state");
  const paths = {
    root,
    backups: path.join(root, "backups"),
    stateFile: path.join(root, "state.json"),
  };

  const restore = () => {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    fs.rmSync(base, { recursive: true, force: true });
  };

  return { base, home, paths, restore };
}

class FakeEnv {
  constructor() {
    this.values = {};
  }
  get(name) {
    return this.values[name];
  }
  setUser(name, value, { dryRun = false } = {}) {
    if (!dryRun) this.values[name] = value;
  }
  unsetUser(name, { dryRun = false } = {}) {
    if (!dryRun) delete this.values[name];
  }
}

module.exports = { isolatedEnv, FakeEnv };
