#!/usr/bin/env python3
"""Extra layer: fail if request data is pasted into SQL text instead of bound with ?.

A source scan, not a runtime firewall. Parameterised queries remain the real protection.
"""
import pathlib
import re
import sys

TEMPLATE = re.compile(r"`(?:\\.|[^`\\])*`", re.S)
SQL = re.compile(r"\b(SELECT\b.+\bFROM|INSERT\s+INTO|UPDATE\b.+\bSET|DELETE\s+FROM)\b", re.S)
TAINT = r"(?:request|req)\.(?:body|query|params|headers)"
UNSAFE = [
    re.compile(r"\$\{[^}]*" + TAINT),  # `... ${request.body.x}`
    re.compile(r"[\"'`]\s*(?:SELECT|INSERT|UPDATE|DELETE)\b[^\n]*[\"'`]\s*\+\s*" + TAINT),
]


# A comparison only chooses between fixed strings; the request value never reaches the SQL.
COMPARISON = re.compile(TAINT + r"\.\w+\s*[!=]==?\s*\"\w*\"")


def scan(root):
    found = []
    for path in sorted(pathlib.Path(root).rglob("*.mjs")):
        source = path.read_text(encoding="utf-8")
        hits = [m.start() for m in TEMPLATE.finditer(source) if SQL.search(m[0]) and UNSAFE[0].search(COMPARISON.sub("", m[0]))]
        hits += [m.start() for m in UNSAFE[1].finditer(source)]
        found += [f"{path}:{source.count(chr(10), 0, at) + 1}" for at in hits]
    return found


if __name__ == "__main__":
    problems = scan(sys.argv[1] if len(sys.argv) > 1 else "backend")
    for problem in problems:
        print(f"Unsafe SQL: {problem}")
    sys.exit(1 if problems else 0)
