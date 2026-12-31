#!/usr/bin/env python3
"""
Chupi University - API ping tool (backend, Python).

Pings the Node API health endpoint and reports whether it is up. Used by the
uptime monitor and by operators to decide whether to fall back to the Python
backup server.

Stdlib only.
"""

from __future__ import annotations

import argparse
import json
import sys
import urllib.error
import urllib.request

DEFAULT_URL = "http://localhost:4567/api/health"


def ping(url: str, timeout: float = 5.0) -> int:
    try:
        req = urllib.request.Request(url, headers={"Accept": "application/json"})
        with urllib.request.urlopen(req, timeout=timeout) as response:
            body = response.read().decode("utf-8", "replace")
            try:
                data = json.loads(body)
                status = data.get("status", "unknown")
                server = data.get("server", "?")
            except json.JSONDecodeError:
                status = "non-json"
                server = "?"
            print(f"UP   HTTP {response.status} status={status} server={server}")
            return 0
    except urllib.error.HTTPError as exc:
        print(f"DOWN HTTP {exc.code}")
        return 1
    except Exception as exc:  # noqa: BLE001
        print(f"DOWN {exc}")
        return 1


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Ping the Chupi University Node API health endpoint.")
    parser.add_argument("--url", default=DEFAULT_URL, help="Health endpoint URL")
    parser.add_argument("--timeout", type=float, default=5.0, help="Request timeout in seconds")
    args = parser.parse_args(argv)
    return ping(args.url, args.timeout)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
