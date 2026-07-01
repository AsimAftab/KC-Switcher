"""Persistent user environment variable management."""

from __future__ import annotations

import logging
import os
import platform
import subprocess

LOG = logging.getLogger(__name__)

GATEWAY_ENV = {
    "ANTHROPIC_BASE_URL": "http://127.0.0.1:9000",
    "ANTHROPIC_API_KEY": "anything",
}


class EnvironmentManager:
    """Manage persistent user-level environment variables."""

    def get(self, name: str) -> str | None:
        return os.environ.get(name)

    def set_user(self, name: str, value: str, *, dry_run: bool = False) -> None:
        LOG.info("Setting user environment variable %s", name)
        if dry_run:
            return
        os.environ[name] = value
        if platform.system() == "Windows":
            self._set_windows(name, value)
        else:
            LOG.warning(
                "Persistent environment writes are not implemented for this OS; "
                "export %s=%s in your shell profile.",
                name,
                value,
            )

    def unset_user(self, name: str, *, dry_run: bool = False) -> None:
        LOG.info("Removing user environment variable %s", name)
        if dry_run:
            return
        os.environ.pop(name, None)
        if platform.system() == "Windows":
            self._unset_windows(name)
        else:
            LOG.warning(
                "Persistent environment removal is not implemented for this OS; "
                "remove %s from your shell profile.",
                name,
            )

    def _set_windows(self, name: str, value: str) -> None:
        import winreg

        with winreg.OpenKey(
            winreg.HKEY_CURRENT_USER,
            "Environment",
            0,
            winreg.KEY_SET_VALUE,
        ) as key:
            winreg.SetValueEx(key, name, 0, winreg.REG_EXPAND_SZ, value)
        self._broadcast_windows_env_change()

    def _unset_windows(self, name: str) -> None:
        import winreg

        with winreg.OpenKey(
            winreg.HKEY_CURRENT_USER,
            "Environment",
            0,
            winreg.KEY_SET_VALUE,
        ) as key:
            try:
                winreg.DeleteValue(key, name)
            except FileNotFoundError:
                pass
        self._broadcast_windows_env_change()

    def _broadcast_windows_env_change(self) -> None:
        # PowerShell-free broadcast keeps this package dependency-free. Failure
        # is non-fatal because new logins and most new shells still pick up the
        # registry values.
        try:
            subprocess.run(
                [
                    "powershell",
                    "-NoProfile",
                    "-Command",
                    "$signature='[DllImport(\"user32.dll\",SetLastError=true,CharSet=CharSet.Auto)] public static extern IntPtr SendMessageTimeout(IntPtr hWnd,uint Msg,UIntPtr wParam,string lParam,uint fuFlags,uint uTimeout,out UIntPtr lpdwResult);';"
                    "$type=Add-Type -MemberDefinition $signature -Name NativeMethods -Namespace Win32 -PassThru;"
                    "$result=[UIntPtr]::Zero;"
                    "$type::SendMessageTimeout([IntPtr]0xffff,0x1A,[UIntPtr]::Zero,'Environment',2,5000,[ref]$result) | Out-Null",
                ],
                check=False,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
        except OSError:
            LOG.debug("Could not broadcast Windows environment change", exc_info=True)
