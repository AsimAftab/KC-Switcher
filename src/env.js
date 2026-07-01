"use strict";

// Persistent user-level environment variable management.
//
// Windows: writes HKCU\Environment via `reg` and broadcasts WM_SETTINGCHANGE so
// newly launched processes (and new Claude Code sessions) pick up the change.
// POSIX: persistent writes are not implemented; we set the in-process value and
// warn so the user can add/remove the export in their shell profile.

const { execFileSync } = require("child_process");
const { log } = require("./logging");

const GATEWAY_ENV = {
  ANTHROPIC_BASE_URL: "http://127.0.0.1:9000",
  ANTHROPIC_API_KEY: "anything",
};

// PowerShell one-liner that broadcasts an environment change to the desktop.
const BROADCAST_PS =
  "$signature='[DllImport(\"user32.dll\",SetLastError=true,CharSet=CharSet.Auto)] " +
  "public static extern IntPtr SendMessageTimeout(IntPtr hWnd,uint Msg,UIntPtr wParam,string lParam,uint fuFlags,uint uTimeout,out UIntPtr lpdwResult);';" +
  "$type=Add-Type -MemberDefinition $signature -Name NativeMethods -Namespace Win32 -PassThru;" +
  "$result=[UIntPtr]::Zero;" +
  "$type::SendMessageTimeout([IntPtr]0xffff,0x1A,[UIntPtr]::Zero,'Environment',2,5000,[ref]$result) | Out-Null";

class EnvironmentManager {
  get(name) {
    return process.env[name];
  }

  setUser(name, value, { dryRun = false } = {}) {
    log.info(`Setting user environment variable ${name}`);
    if (dryRun) return;
    process.env[name] = value;
    if (process.platform === "win32") {
      this._setWindows(name, value);
    } else {
      log.warn(
        `Persistent environment writes are not implemented for this OS; ` +
          `export ${name}=${value} in your shell profile.`
      );
    }
  }

  unsetUser(name, { dryRun = false } = {}) {
    log.info(`Removing user environment variable ${name}`);
    if (dryRun) return;
    delete process.env[name];
    if (process.platform === "win32") {
      this._unsetWindows(name);
    } else {
      log.warn(
        `Persistent environment removal is not implemented for this OS; ` +
          `remove ${name} from your shell profile.`
      );
    }
  }

  _setWindows(name, value) {
    execFileSync(
      "reg",
      ["add", "HKCU\\Environment", "/v", name, "/t", "REG_EXPAND_SZ", "/d", value, "/f"],
      { stdio: "ignore" }
    );
    this._broadcastWindows();
  }

  _unsetWindows(name) {
    try {
      execFileSync("reg", ["delete", "HKCU\\Environment", "/v", name, "/f"], { stdio: "ignore" });
    } catch (err) {
      // Value was not present; nothing to remove.
    }
    this._broadcastWindows();
  }

  _broadcastWindows() {
    // Failure is non-fatal: new logins and most new shells still pick up the
    // registry values even if the live broadcast does not reach them.
    try {
      execFileSync("powershell", ["-NoProfile", "-Command", BROADCAST_PS], { stdio: "ignore" });
    } catch (err) {
      log.debug("Could not broadcast Windows environment change");
    }
  }
}

module.exports = { GATEWAY_ENV, EnvironmentManager };
