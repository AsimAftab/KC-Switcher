"""Logging helpers for the command-line interface."""

from __future__ import annotations

import logging
import sys


class ColorFormatter(logging.Formatter):
    """Small ANSI color formatter that keeps non-TTY output plain."""

    COLORS = {
        logging.DEBUG: "\033[36m",
        logging.INFO: "\033[32m",
        logging.WARNING: "\033[33m",
        logging.ERROR: "\033[31m",
        logging.CRITICAL: "\033[31;1m",
    }
    RESET = "\033[0m"

    def __init__(self, use_color: bool) -> None:
        super().__init__("%(levelname)s: %(message)s")
        self.use_color = use_color

    def format(self, record: logging.LogRecord) -> str:
        message = super().format(record)
        if not self.use_color:
            return message
        color = self.COLORS.get(record.levelno)
        return f"{color}{message}{self.RESET}" if color else message


def configure_logging(verbose: bool = False, color: bool = True) -> logging.Logger:
    """Configure root logging once and return this package's logger."""

    level = logging.DEBUG if verbose else logging.INFO
    handler = logging.StreamHandler()
    handler.setFormatter(ColorFormatter(use_color=color and sys.stderr.isatty()))

    root = logging.getLogger()
    root.handlers.clear()
    root.setLevel(level)
    root.addHandler(handler)

    return logging.getLogger("claude_provider_switch")
