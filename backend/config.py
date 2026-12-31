#!/usr/bin/env python3
"""
Chupi University - configuration (backend, Python).

Loads and validates environment configuration from .env and process
environment, with sensible defaults. Used by the Python backup server, WSGI
server, and operational scripts so all Python tooling reads configuration
the same way.

Stdlib only. Secrets are never logged or returned.
"""

from __future__ import annotations

import os
from typing import Optional

ENV_CANDIDATES = (".env", ".env.local")


def load_env(path: Optional[str] = None) -> dict:
    """Load a .env file into a dict (process env takes precedence)."""
    values: dict = {}
    if path is None:
        for candidate in ENV_CANDIDATES:
            if os.path.isfile(candidate):
                path = candidate
                break
    if path and os.path.isfile(path):
        with open(path, "r", encoding="utf-8") as handle:
            for raw in handle:
                line = raw.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                key, _, value = line.partition("=")
                values[key.strip()] = value.strip().strip('"').strip("'")
    # Process environment overrides the file.
    for key, value in os.environ.items():
        values[key] = value
    return values


def required(name: str, config: dict, default: Optional[str] = None) -> str:
    """Return a required config value, raising if missing."""
    value = config.get(name, default)
    if value is None or value == "":
        raise RuntimeError(f"required configuration missing: {name}")
    return value


def optional(name: str, config: dict, default: Optional[str] = None) -> Optional[str]:
    return config.get(name, default)


def bool_flag(name: str, config: dict, default: bool = False) -> bool:
    value = config.get(name)
    if value is None:
        return default
    return str(value).strip().lower() in ("1", "true", "yes", "on")


def int_flag(name: str, config: dict, default: int = 0) -> int:
    value = config.get(name)
    if value is None or value == "":
        return default
    try:
        return int(value)
    except ValueError:
        return default


class AppConfig:
    """Typed configuration for the Chupi University Python services."""

    def __init__(self, config: Optional[dict] = None):
        self._config = config or load_env()
        self.port = int_flag("PORT", self._config, 4568)
        self.host = optional("HOST", self._config, "127.0.0.1") or "127.0.0.1"
        self.db_host = optional("DB_HOST", self._config, "localhost")
        self.db_port = int_flag("DB_PORT", self._config, 3306)
        self.db_user = optional("DB_USER", self._config, "root")
        self.db_name = optional("DB_NAME", self._config, "chupi_uni")
        self.node_api_url = optional("NODE_API_URL", self._config)
        self.backup_mode = bool_flag("BACKUP_MODE", self._config, False)
        self.staff_mfa_key = optional("STAFF_MFA_ENCRYPTION_KEY", self._config)
        self.trust_proxy_hops = int_flag("TRUST_PROXY_HOPS", self._config, 0)

    def validate(self) -> list:
        """Return a list of validation problems (empty = OK)."""
        problems: list = []
        if not self.db_name:
            problems.append("DB_NAME is required")
        if self.port < 1 or self.port > 65535:
            problems.append("PORT must be between 1 and 65535")
        return problems


def load_config(path: Optional[str] = None) -> AppConfig:
    return AppConfig(load_env(path))


__all__ = [
    "load_env", "required", "optional", "bool_flag", "int_flag",
    "AppConfig", "load_config",
]
