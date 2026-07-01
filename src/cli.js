"use strict";

// Command-line interface for kc-switcher.

const readline = require("readline");
const path = require("path");
const { configureLogging, log } = require("./logging");
const { appPaths, loadState, discoverClaudePaths } = require("./config");
const { GATEWAY_ENV, EnvironmentManager } = require("./env");
const { isGatewayReachable } = require("./gateway");
const { claudeProcessesRunning } = require("./process");
const { listBackups, mostRecentBackup, createBackup, restoreBackup } = require("./backup");
const { PROVIDERS, PLANNED_PROVIDERS, switchToKiro, switchToClaude } = require("./providers");

const VERSION = require("../package.json").version;

function parseArgs(argv) {
  const opts = { dryRun: false, verbose: false, color: true, yes: false, args: [] };
  const rest = [];
  for (const arg of argv) {
    switch (arg) {
      case "--dry-run":
        opts.dryRun = true;
        break;
      case "--verbose":
      case "-v":
        opts.verbose = true;
        break;
      case "--no-color":
        opts.color = false;
        break;
      case "--yes":
      case "-y":
        opts.yes = true;
        break;
      default:
        rest.push(arg);
    }
  }
  opts.command = rest[0];
  opts.args = rest.slice(1);
  return opts;
}

function confirm(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, (answer) => {
      rl.close();
      resolve(["y", "yes"].includes(answer.trim().toLowerCase()));
    });
  });
}

function printUsage() {
  console.log(`kc-switcher — switch Claude Code between providers

Usage:
  kc-switcher use <provider>   Switch active provider (kiro | claude)
  kc-switcher status           Show current provider status
  kc-switcher list             List supported and planned providers
  kc-switcher doctor           Run environment/health diagnostics
  kc-switcher backup           Create a manual backup
  kc-switcher restore          Restore the most recent backup
  kc-switcher version          Print version

Global flags:
  --dry-run    Show what would change without writing anything
  --verbose    Enable debug logging
  --no-color   Disable colored output
  --yes, -y    Assume yes for confirmation prompts`);
}

function commandVersion() {
  console.log(VERSION);
  return 0;
}

function commandList() {
  const state = loadState();
  const active = state.active_provider || "unknown";
  console.log("Supported providers:");
  for (const provider of Object.values(PROVIDERS)) {
    const marker = provider.name === active ? " (active)" : "";
    console.log(`  - ${provider.name.padEnd(20)} ${provider.display}${marker}`);
  }
  console.log("\nPlanned providers:");
  for (const provider of PLANNED_PROVIDERS) {
    console.log(`  - ${provider.name.padEnd(20)} ${provider.display}`);
  }
  return 0;
}

async function commandStatus() {
  const paths = appPaths();
  const state = loadState(paths);
  const manager = new EnvironmentManager();
  const discovered = discoverClaudePaths();
  const backups = listBackups(paths);
  const baseUrl = manager.get("ANTHROPIC_BASE_URL");
  const apiKey = manager.get("ANTHROPIC_API_KEY");
  const gatewayReachable = await isGatewayReachable(GATEWAY_ENV.ANTHROPIC_BASE_URL);

  const authMode = baseUrl ? "gateway env vars" : "claude login/subscription or unknown";
  console.log(`Active provider: ${state.active_provider || "unknown"}`);
  console.log(`ANTHROPIC_BASE_URL: ${baseUrl || "<unset>"}`);
  console.log(`ANTHROPIC_API_KEY set: ${apiKey ? "yes" : "no"}`);
  console.log(`Kiro gateway reachable: ${gatewayReachable ? "yes" : "no"}`);
  console.log(`Backups exist: ${backups.length ? "yes" : "no"}`);
  console.log(`Backup path: ${paths.backups}`);
  console.log("Claude configuration paths:");
  if (discovered.length) {
    for (const item of discovered) console.log(`  - ${item.path} (${item.reason})`);
  } else {
    console.log("  - <none detected>");
  }
  console.log(`Current authentication mode: ${authMode}`);
  return 0;
}

async function commandDoctor() {
  const paths = appPaths();
  const manager = new EnvironmentManager();
  const gatewayReachable = await isGatewayReachable(GATEWAY_ENV.ANTHROPIC_BASE_URL);
  const running = claudeProcessesRunning();
  const discovered = discoverClaudePaths();
  const backups = listBackups(paths);

  const checks = [
    ["Node version", `${process.version} (>=16.7 required)`, process.versions.node.split(".").map(Number)[0] >= 16],
    ["Kiro gateway reachable", gatewayReachable ? "http://127.0.0.1:9000" : "not reachable", gatewayReachable],
    ["Claude config discovered", discovered.length ? `${discovered.length} path(s)` : "none", discovered.length > 0],
    ["Backups present", backups.length ? `${backups.length} backup(s)` : "none", backups.length > 0],
    ["ANTHROPIC_BASE_URL", manager.get("ANTHROPIC_BASE_URL") || "<unset>", true],
    ["Claude Code running", running.length ? "yes (restart after switching)" : "no", true],
  ];

  console.log("kc-switcher doctor\n");
  for (const [label, detail, ok] of checks) {
    console.log(`  ${ok ? "[ok]  " : "[warn]"} ${label}: ${detail}`);
  }
  return 0;
}

function commandBackup(dryRun) {
  const result = createBackup({ kind: "manual", dryRun });
  console.log(`${dryRun ? "Would create" : "Created"} backup: ${result.path}`);
  return 0;
}

async function commandRestore(opts) {
  const backup = mostRecentBackup();
  if (!backup) throw new Error("No backups exist.");
  if (!opts.yes) {
    const ok = await confirm(`Restore most recent backup ${backup}? [y/N] `);
    if (!ok) {
      console.log("Restore cancelled.");
      return 1;
    }
  }
  restoreBackup(backup, { createSafetyBackup: true, dryRun: opts.dryRun });
  console.log(`${opts.dryRun ? "Would restore" : "Restored"} backup: ${backup}`);
  return 0;
}

async function commandUse(opts) {
  const provider = opts.args[0];
  if (!provider) {
    log.error("Missing provider. Usage: kc-switcher use <kiro|claude>");
    return 1;
  }
  if (!PROVIDERS[provider]) {
    const supported = Object.keys(PROVIDERS).join(", ");
    const planned = PLANNED_PROVIDERS.map((p) => p.name).join(", ");
    log.error(`Unknown or unsupported provider: ${provider}`);
    log.error(`Supported now: ${supported}`);
    log.error(`Planned: ${planned}`);
    return 1;
  }

  // Dry-run writes nothing, so don't block on the "Claude is running" prompt.
  const common = { dryRun: opts.dryRun, assumeYes: opts.yes || opts.dryRun, confirm };
  const changes =
    provider === "kiro" ? await switchToKiro(common) : await switchToClaude(common);

  console.log(`${opts.dryRun ? "Would switch" : "Switched"} to ${provider}.`);
  for (const change of changes) console.log(`  - ${change}`);
  if (provider === "kiro") {
    console.log("Restart Claude Code so it inherits the gateway environment variables.");
  } else {
    console.log("Restart Claude Code so it uses the restored Claude subscription configuration.");
  }
  return 0;
}

async function main(argv) {
  const opts = parseArgs(argv || []);
  configureLogging({ verbose: opts.verbose, color: opts.color });

  try {
    switch (opts.command) {
      case "use":
        return await commandUse(opts);
      case "status":
        return await commandStatus();
      case "list":
        return commandList();
      case "doctor":
        return await commandDoctor();
      case "backup":
        return commandBackup(opts.dryRun);
      case "restore":
        return await commandRestore(opts);
      case "version":
      case "--version":
      case "-V":
        return commandVersion();
      case undefined:
      case "help":
      case "--help":
      case "-h":
        printUsage();
        return opts.command === undefined ? 1 : 0;
      default:
        log.error(`Unknown command: ${opts.command}`);
        printUsage();
        return 1;
    }
  } catch (err) {
    if (err && err.code === "SIGINT") {
      console.error("Aborted.");
      return 130;
    }
    log.error(err instanceof Error ? err.message : String(err));
    if (opts.verbose && err instanceof Error) log.debug(err.stack || "");
    return 1;
  }
}

module.exports = { main, parseArgs };
