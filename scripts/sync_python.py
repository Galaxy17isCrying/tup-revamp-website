#!/usr/bin/env python3
"""
Chupi University - data sync (backend, Python).

Syncs the data/*.yml files into the MySQL database (faculties, colleges
reference) and exports a JSON snapshot. Intended for deploy-time seeding and
for keeping the Python backup server's content in sync with the database.

Stdlib only (shells out to the mysql client).
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from typing import Any, Dict, List

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(ROOT, "data")
sys.path.insert(0, os.path.join(ROOT, "scripts"))
from yaml_subset import parse_file as _parse_file  # noqa: E402


def load_env(path: str) -> dict:
    values = {}
    if not os.path.isfile(path):
        return values
    with open(path, "r", encoding="utf-8") as handle:
        for raw in handle:
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, value = line.partition("=")
            values[key.strip()] = value.strip().strip('"').strip("'")
    return values


def mysql_cmd(config: dict):
    env = os.environ.copy()
    if config.get("password"):
        env["MYSQL_PWD"] = config["password"]
    cmd = ["mysql", "-h", config.get("host", "localhost"),
           "-P", str(config.get("port", 3306)),
           "-u", config.get("user", "root")]
    if config.get("database"):
        cmd.append(config["database"])
    return cmd, env


def run_sql(config, sql):
    cmd, env = mysql_cmd(config)
    proc = subprocess.run(cmd, input=sql.encode("utf-8"),
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE, env=env)
    if proc.returncode != 0:
        raise RuntimeError(proc.stderr.decode("utf-8", "replace") or "mysql failed")


def sql_str(value: Any) -> str:
    if value is None:
        return "NULL"
    return "'" + str(value).replace("\\", "\\\\").replace("'", "''") + "'"


def sync_faculties(config, colleges: List[Dict[str, Any]]) -> int:
    rows = []
    seen = set()
    for college in colleges:
        code = college.get("code")
        if code and code not in seen:
            rows.append((code, college.get("name")))
            seen.add(code)
    if not rows:
        return 0
    values = ", ".join(f"({sql_str(c)}, {sql_str(n)})" for c, n in rows)
    run_sql(config, "CREATE TABLE IF NOT EXISTS faculties (code VARCHAR(8) PRIMARY KEY, name VARCHAR(120) NOT NULL) ENGINE=InnoDB;")
    run_sql(config, "DELETE FROM faculties;")
    run_sql(config, f"INSERT INTO faculties (code, name) VALUES {values};")
    return len(rows)


def snapshot(config, out_path: str) -> Dict[str, Any]:
    payload = {}
    for name in ["colleges.yml", "term.yml", "nav.yml", "announcements.yml", "site.yml"]:
        path = os.path.join(DATA_DIR, name)
        payload[name] = _parse_file(path) if os.path.isfile(path) else None
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, indent=2)
    return payload


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Sync data/*.yml to MySQL and export JSON snapshot.")
    parser.add_argument("--env", default=None)
    parser.add_argument("--snapshot", default=None, help="Write JSON snapshot to this file")
    args = parser.parse_args(argv)

    env_path = args.env or os.path.join(ROOT, ".env")
    config = load_env(env_path) if os.path.isfile(env_path) else {}
    config.setdefault("database", "chupi_uni")

    colleges = _parse_file(os.path.join(DATA_DIR, "colleges.yml")) or []
    count = sync_faculties(config, colleges)
    print(f"Synced {count} faculties into {config.get('database')}")

    if args.snapshot:
        snapshot(config, args.snapshot)
        print(f"Wrote snapshot to {args.snapshot}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
