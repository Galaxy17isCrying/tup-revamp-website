#!/usr/bin/env python3
"""
Chupi University - uptime monitor for the Node API.

Polls the Node API health endpoint (/api/health) and, when the API is down,
writes a fallback-mode marker that the Python backup server can pick up
(BACKUP_MODE env). This is the "switch" between the normal frontend-backed
site and the Python backup server when the JavaScript backend is not serving
successfully.

Usage
-----
    python scripts/uptime_monitor.py              # one check, exit code = status
    python scripts/uptime_monitor.py --watch --interval 30 --marker .backup-mode
    python scripts/uptime_monitor.py --url http://localhost:4567/api/health

Stdlib only.
"""

import argparse
import json
import os
import signal
import sys
import time
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_URL = "http://localhost:4567/api/health"
DEFAULT_MARKER = os.path.join(ROOT, ".backup-mode")
DEFAULT_INTERVAL = 30
DEFAULT_TIMEOUT = 5


def check(url, timeout=DEFAULT_TIMEOUT):
    """Return (ok: bool, detail: str)."""
    try:
        req = urllib.request.Request(url, headers={"Accept": "application/json"})
        with urllib.request.urlopen(req, timeout=timeout) as response:
            body = response.read().decode("utf-8", "replace")
            if response.status != 200:
                return False, f"HTTP {response.status}"
            try:
                data = json.loads(body)
                if data.get("status") == "ok":
                    return True, f"api ok ({data.get('server','?')})"
                return False, f"api status: {data.get('status')}"
            except json.JSONDecodeError:
                return True, f"HTTP {response.status} (non-json body)"
    except urllib.error.HTTPError as exc:
        return False, f"HTTP {exc.code}"
    except urllib.error.URLError as exc:
        return False, f"unreachable: {exc}"
    except OSError as exc:
        return False, f"error: {exc}"


def write_marker(path, value):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as handle:
        handle.write(str(int(bool(value))) + "\n")
    os.replace(tmp, path)


def remove_marker(path):
    try:
        os.remove(path)
    except FileNotFoundError:
        pass


def marker_active(path):
    try:
        with open(path, "r", encoding="utf-8") as handle:
            return handle.read().strip() == "1"
    except FileNotFoundError:
        return False


def run_once(url, marker_path, timeout):
    ok, detail = check(url, timeout=timeout)
    if ok:
        remove_marker(marker_path)
    else:
        write_marker(marker_path, True)
    stamp = time.strftime("%Y-%m-%d %H:%M:%S")
    state = "UP   " if ok else "DOWN "
    print(f"[{stamp}] {state} {detail}  (marker {'on' if marker_active(marker_path) else 'off'})")
    return ok


def main(argv=None):
    parser = argparse.ArgumentParser(description="Monitor the Chupi University Node API health.")
    parser.add_argument("--url", default=DEFAULT_URL, help="Health endpoint URL")
    parser.add_argument("--marker", default=DEFAULT_MARKER, help="Fallback-mode marker file")
    parser.add_argument("--interval", type=float, default=DEFAULT_INTERVAL,
                        help="Watch interval in seconds (0 = one check)")
    parser.add_argument("--timeout", type=float, default=DEFAULT_TIMEOUT,
                        help="Request timeout in seconds")
    args = parser.parse_args(argv)

    stop = {"value": False}

    def handle_signal(signum, frame):
        stop["value"] = True
        print("\nStopping monitor...")

    signal.signal(signal.SIGINT, handle_signal)
    if hasattr(signal, "SIGTERM"):
        signal.signal(signal.SIGTERM, handle_signal)

    ok = run_once(args.url, args.marker, args.timeout)
    if args.interval and args.interval > 0:
        while not stop["value"]:
            time.sleep(args.interval)
            if stop["value"]:
                break
            run_once(args.url, args.marker, args.timeout)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
