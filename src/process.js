"use strict";

// Best-effort Claude Code process detection without third-party dependencies.

const { execFileSync } = require("child_process");

function claudeProcessesRunning() {
  if (process.platform === "win32") return windowsProcesses();
  return posixProcesses();
}

function windowsProcesses() {
  let out;
  try {
    out = execFileSync("tasklist", ["/FO", "CSV", "/NH"], { encoding: "utf8" });
  } catch (err) {
    return [];
  }
  return out
    .split(/\r?\n/)
    .filter((line) => line.toLowerCase().includes("claude"));
}

function posixProcesses() {
  let out;
  try {
    out = execFileSync("ps", ["-ax", "-o", "comm="], { encoding: "utf8" });
  } catch (err) {
    return [];
  }
  return out
    .split(/\r?\n/)
    .filter((line) => line.toLowerCase().includes("claude"));
}

module.exports = { claudeProcessesRunning };
