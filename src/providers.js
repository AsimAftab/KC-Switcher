"use strict";

// Provider registry and switching orchestration.
//
// A provider is switched by (optionally) checking a gateway is reachable,
// preserving the Claude baseline in a backup, then setting or clearing the
// relevant user environment variables. New providers are added by registering a
// profile here rather than special-casing the CLI.

const { GATEWAY_ENV, EnvironmentManager } = require("./env");
const { appPaths, saveState } = require("./config");
const { ensureOriginalBackup, originalBackup, restoreBackup } = require("./backup");
const { isGatewayReachable } = require("./gateway");
const { claudeProcessesRunning } = require("./process");
const { log } = require("./logging");

// Supported providers you can `use` today.
const PROVIDERS = {
  kiro: {
    name: "kiro",
    display: "Kiro Gateway",
    env: GATEWAY_ENV,
    healthUrl: GATEWAY_ENV.ANTHROPIC_BASE_URL,
  },
  claude: {
    name: "claude",
    display: "Claude Subscription",
    env: {},
    healthUrl: null,
  },
};

// Declared but not yet implemented; surfaced by `list` so intent is visible.
const PLANNED_PROVIDERS = [
  { name: "anthropic", display: "Anthropic API" },
  { name: "openrouter", display: "OpenRouter" },
  { name: "litellm", display: "LiteLLM" },
  { name: "azure-openai", display: "Azure OpenAI" },
  { name: "ollama", display: "Ollama" },
  { name: "lmstudio", display: "LM Studio" },
  { name: "openai-compatible", display: "OpenAI-compatible endpoint" },
];

async function warnIfClaudeRunning({ assumeYes = false, processesRunning = claudeProcessesRunning, confirm } = {}) {
  const processes = processesRunning();
  if (!processes.length) return;
  log.warn("Claude Code appears to be running. Restart it after switching providers.");
  if (assumeYes) return;
  const proceed = confirm ? await confirm("Claude Code may be running. Continue anyway? [y/N] ") : false;
  if (!proceed) throw new Error("Aborted because Claude Code is running.");
}

// Switch Claude Code to the local Kiro gateway.
async function switchToKiro({
  paths = appPaths(),
  envManager = new EnvironmentManager(),
  dryRun = false,
  assumeYes = false,
  isReachable = isGatewayReachable,
  processesRunning,
  confirm,
} = {}) {
  if (!(await isReachable(GATEWAY_ENV.ANTHROPIC_BASE_URL))) {
    throw new Error("Kiro gateway is not reachable at http://127.0.0.1:9000. No changes were made.");
  }

  await warnIfClaudeRunning({ assumeYes, processesRunning, confirm });
  const backup = ensureOriginalBackup({ paths, dryRun });

  const changes = [`backup: ${backup.path} (${backup.reason})`];
  for (const [key, value] of Object.entries(GATEWAY_ENV)) {
    envManager.setUser(key, value, { dryRun });
    changes.push(`set ${key}`);
  }

  saveState({ active_provider: PROVIDERS.kiro.name }, paths, dryRun);
  changes.push("active provider recorded as kiro");
  return changes;
}

// Restore Claude Code's original subscription configuration.
async function switchToClaude({
  paths = appPaths(),
  envManager = new EnvironmentManager(),
  dryRun = false,
  assumeYes = false,
  processesRunning,
  confirm,
} = {}) {
  await warnIfClaudeRunning({ assumeYes, processesRunning, confirm });

  const backup = originalBackup(paths);
  if (!backup) {
    throw new Error("No original backup exists. Run `kc-switcher backup` before restoring.");
  }

  restoreBackup(backup, { createSafetyBackup: true, paths, dryRun });
  const changes = [`restored original backup: ${backup}`];

  for (const key of Object.keys(GATEWAY_ENV)) {
    envManager.unsetUser(key, { dryRun });
    changes.push(`removed ${key}`);
  }

  saveState({ active_provider: PROVIDERS.claude.name }, paths, dryRun);
  changes.push("active provider recorded as claude");
  return changes;
}

module.exports = {
  PROVIDERS,
  PLANNED_PROVIDERS,
  warnIfClaudeRunning,
  switchToKiro,
  switchToClaude,
};
