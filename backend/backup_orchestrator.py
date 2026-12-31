#!/usr/bin/env python3
"""
Chupi University - backup orchestrator (backend, Python).

Coordinates the Python fallback/backup system: rendering static fallback
pages, running the content/uptime checks, and starting the backup server.
This is the entry point an operator uses to prepare and operate the backup
system when the Node/React frontend cannot load successfully.

Stdlib only.
"""

from __future__ import annotations

import os
import subprocess
import sys
import time
from typing import Optional

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "backend"))
sys.path.insert(0, os.path.join(ROOT, "scripts"))

from config import load_config  # noqa: E402


def run(cmd: list, cwd: str = ROOT) -> int:
    print("+ " + " ".join(cmd))
    return subprocess.run(cmd, cwd=cwd).returncode


def render_backup_pages() -> int:
    """Pre-render static HTML fallback pages into dist/backup/."""
    return run([sys.executable, "scripts/render_backup_pages.py", "--clean"])


def lint_content() -> int:
    """Validate data/*.yml before rendering."""
    return run([sys.executable, "scripts/content_lint.py", "--strict"])


def security_audit() -> int:
    """Run the backend security audit (non-fatal; reports only)."""
    print("Running security audit (findings are informational)...")
    return run([sys.executable, "scripts/security_audit.py"])


def check_api_health(url: str, timeout: float = 5.0) -> bool:
    """Return True if the Node API health endpoint responds OK."""
    import urllib.request
    try:
        import json
        with urllib.request.urlopen(url, timeout=timeout) as response:
            data = json.loads(response.read().decode("utf-8"))
            return data.get("status") == "ok"
    except Exception:
        return False


def start_backup_server(port: int, background: bool = False) -> Optional[int]:
    """Start the Python backup server. Returns the process PID if backgrounded."""
    cmd = [sys.executable, "backend/backup_server.py", f"--port={port}"]
    if background:
        proc = subprocess.Popen(cmd, cwd=ROOT)
        print(f"Backup server started (PID {proc.pid}) on port {port}")
        return proc.pid
    return run(cmd)


def orchestrate(port: int = 4568,
                api_url: str = "http://localhost:4567/api/health",
                skip_render: bool = False) -> int:
    """Run the full backup preparation: lint, render, then report API status."""
    problems: list = []

    if not skip_render:
        rc = lint_content()
        if rc != 0:
            problems.append("content lint failed")
        rc = render_backup_pages()
        if rc != 0:
            problems.append("backup page render failed")

    security_audit()  # informational only

    api_up = check_api_health(api_url)
    print(f"Node API health: {'up' if api_up else 'down'} ({api_url})")

    if problems:
        print("Orchestration completed with problems:")
        for p in problems:
            print(f"  - {p}")
        return 1
    print("Backup system ready.")
    if not api_up:
        print("Note: Node API is down; start the backup server to serve fallback pages.")
    return 0


def main(argv=None) -> int:
    import argparse
    parser = argparse.ArgumentParser(description="Chupi University backup orchestrator.")
    parser.add_argument("--port", type=int, default=4568, help="Backup server port")
    parser.add_argument("--api-url", default="http://localhost:4567/api/health")
    parser.add_argument("--skip-render", action="store_true",
                        help="skip linting and rendering backup pages")
    parser.add_argument("--start", action="store_true",
                        help="start the backup server after preparing")
    args = parser.parse_args(argv)

    config = load_config()
    problems = config.validate()
    if problems:
        print("Configuration problems:")
        for p in problems:
            print(f"  - {p}")
        return 1

    rc = orchestrate(port=args.port, api_url=args.api_url, skip_render=args.skip_render)
    if rc != 0:
        return rc

    if args.start:
        return start_backup_server(port=args.port, background=False) or 0
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
