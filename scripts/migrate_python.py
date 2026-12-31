#!/usr/bin/env python3
"""
Chupi University - database migration runner (backend, Python).

Applies SQL migration files in order, tracking applied migrations in a
schema_migrations table. This is a stdlib alternative to the Node
scripts/migrate.mjs, intended for environments where the Python toolchain
is the preferred operational path.

Usage
-----
    python scripts/migrate_python.py                # apply pending migrations
    python scripts/migrate_python.py --status       # show applied/pending
    python scripts/migrate_python.py --file database/schema.sql

Environment (.env) supplies DB connection details; the mysql client is used
via subprocess, so no Python MySQL driver is required.
"""

from __future__ import annotations

import argparse
import os
import subprocess
import sys
from typing import List, Optional

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MIGRATIONS_DIR = os.path.join(ROOT, "database")
SCHEMA_FILE = os.path.join(MIGRATIONS_DIR, "schema.sql")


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


def mysql_cmd(config: dict) -> List[str]:
    env = os.environ.copy()
    if config.get("password"):
        env["MYSQL_PWD"] = config["password"]
    cmd = [
        "mysql", "-h", config.get("host", "localhost"),
        "-P", str(config.get("port", 3306)),
        "-u", config.get("user", "root"),
    ]
    if config.get("database"):
        cmd.append(config["database"])
    return cmd, env


def run_sql(config: dict, sql: str) -> None:
    cmd, env = mysql_cmd(config)
    proc = subprocess.run(cmd, input=sql.encode("utf-8"),
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE, env=env)
    if proc.returncode != 0:
        raise RuntimeError(proc.stderr.decode("utf-8", "replace") or "mysql failed")


def ensure_migrations_table(config: dict) -> None:
    run_sql(config, """
CREATE TABLE IF NOT EXISTS schema_migrations (
  filename VARCHAR(255) NOT NULL PRIMARY KEY,
  applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;
""")


def applied_migrations(config: dict) -> set:
    cmd, env = mysql_cmd(config)
    proc = subprocess.run(cmd, input=b"SELECT filename FROM schema_migrations;",
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE, env=env)
    if proc.returncode != 0:
        return set()
    output = proc.stdout.decode("utf-8", "replace")
    names = set()
    for line in output.splitlines():
        line = line.strip()
        if line and line != "filename" and not line.startswith("+"):
            names.add(line.split("|")[0].strip())
    return names


def migration_files() -> List[str]:
    if not os.path.isdir(MIGRATIONS_DIR):
        return []
    files = [f for f in os.listdir(MIGRATIONS_DIR) if f.endswith(".sql")]
    return sorted(files)


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Apply Chupi University SQL migrations.")
    parser.add_argument("--status", action="store_true", help="Show migration status and exit")
    parser.add_argument("--file", default=None, help="Apply a single SQL file")
    parser.add_argument("--env", default=None, help="Path to .env (default: .env)")
    args = parser.parse_args(argv)

    env_path = args.env or os.path.join(ROOT, ".env")
    config = load_env(env_path) if os.path.isfile(env_path) else {}
    config.setdefault("database", "chupi_uni")

    if args.file:
        if not os.path.isfile(args.file):
            print(f"Migration file not found: {args.file}")
            return 1
        with open(args.file, "r", encoding="utf-8") as handle:
            sql = handle.read()
        ensure_migrations_table(config)
        already = applied_migrations(config)
        name = os.path.basename(args.file)
        if name in already:
            print(f"Already applied: {name}")
            return 0
        run_sql(config, sql)
        run_sql(config, "INSERT INTO schema_migrations (filename) VALUES (%s);" % name.replace("'", "''"))
        print(f"Applied: {name}")
        return 0

    ensure_migrations_table(config)
    already = applied_migrations(config)
    pending = [f for f in migration_files() if f not in already]

    if args.status:
        print("Applied migrations:")
        for name in sorted(already):
            print(f"  [x] {name}")
        print("Pending migrations:")
        for name in pending:
            print(f"  [ ] {name}")
        return 0

    if not pending:
        print("No pending migrations.")
        return 0

    for name in pending:
        path = os.path.join(MIGRATIONS_DIR, name)
        print(f"Applying: {name}")
        with open(path, "r", encoding="utf-8") as handle:
            sql = handle.read()
        run_sql(config, sql)
        run_sql(config, "INSERT INTO schema_migrations (filename) VALUES (%s);" % name.replace("'", "''"))
    print(f"Applied {len(pending)} migration(s).")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
