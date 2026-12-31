#!/usr/bin/env python3
"""
Chupi University - health check library (backend, Python).

Reusable health-check helpers used by the Python backup server, WSGI server,
and uptime monitor. Stdlib only.
"""

from __future__ import annotations

import json
import urllib.error
import urllib.request
from typing import Any, Dict, Optional


def check_url(url: str, timeout: float = 5.0) -> Dict[str, Any]:
    """Check a JSON health URL. Returns {ok, status, detail, server}."""
    try:
        req = urllib.request.Request(url, headers={"Accept": "application/json"})
        with urllib.request.urlopen(req, timeout=timeout) as response:
            body = response.read().decode("utf-8", "replace")
            data = json.loads(body) if body else {}
            return {
                "ok": response.status == 200 and data.get("status") == "ok",
                "status": response.status,
                "detail": data.get("status", "ok"),
                "server": data.get("server", "unknown"),
            }
    except urllib.error.HTTPError as exc:
        return {"ok": False, "status": exc.code, "detail": str(exc), "server": "unknown"}
    except Exception as exc:  # noqa: BLE001
        return {"ok": False, "status": None, "detail": str(exc), "server": "unknown"}


def health_payload(server_name: str, checks: Dict[str, Any]) -> Dict[str, Any]:
    """Build a combined health payload from named sub-checks."""
    overall = all(c.get("ok") for c in checks.values())
    return {
        "status": "ok" if overall else "degraded",
        "server": server_name,
        "checks": checks,
    }


__all__ = ["check_url", "health_payload"]
