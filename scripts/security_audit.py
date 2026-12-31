#!/usr/bin/env python3
"""
Chupi University - backend security audit.

Source-level security review that runs without a database or network. It
inspects the Node/Express backend, environment files, and gitignore for common
configuration and implementation problems. Use it alongside
scripts/sql_guard.py (which targets SQL-injection patterns) and before each
release.

Exit codes
----------
    0  all checks passed (no findings)
    1  one or more warnings found
    2  one or more failures found

Stdlib only.
"""

import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BACKEND_DIR = os.path.join(ROOT, "backend")

findings = []  # list of (severity, file, line, message, hint)
# severity: "fail" or "warn"


def add(severity, file, line, message, hint=""):
    findings.append((severity, file, line, message, hint))


def read_text(path):
    try:
        with open(path, "r", encoding="utf-8", errors="replace") as handle:
            return handle.read()
    except OSError:
        return None


def line_at(source, lineno):
    lines = source.split("\n")
    if 1 <= lineno <= len(lines):
        return lines[lineno - 1].strip()
    return ""


def scan_file(patterns, path, source):
    """Run (name, regex, hint) tuples over source; report line of first match."""
    for entry in patterns:
        name, regex = entry[0], entry[1]
        hint = entry[2] if len(entry) > 2 else ""
        for match in regex.finditer(source):
            lineno = source.count("\n", 0, match.start()) + 1
            snippet = line_at(source, lineno)
            add("warn", path, lineno, f"{name}: {snippet}", hint)


# ---------------------------------------------------------------------------
# File discovery
# ---------------------------------------------------------------------------

backend_files = []
for name in sorted(os.listdir(BACKEND_DIR)):
    if name.endswith(".mjs"):
        backend_files.append(os.path.join(BACKEND_DIR, name))

package_json = read_text(os.path.join(ROOT, "package.json"))
env_example = read_text(os.path.join(ROOT, ".env.example"))
gitignore = read_text(os.path.join(ROOT, ".gitignore"))

# ---------------------------------------------------------------------------
# 1. Environment & secrets
# ---------------------------------------------------------------------------

env_present = os.path.isfile(os.path.join(ROOT, ".env"))
if env_present:
    add("warn", ".env", 0, ".env file exists locally", "Make sure it is in .gitignore and never committed.")
else:
    add("warn", ".env.example", 0, "No local .env; copy .env.example and fill secrets before running")

if gitignore and ".env" not in gitignore:
    add("fail", ".gitignore", 0, ".env is not listed in .gitignore", "Add '.env' and '.env.*' so secrets are not committed")

if env_example:
    if "STAFF_MFA_ENCRYPTION_KEY" not in env_example:
        add("fail", ".env.example", 0, "STAFF_MFA_ENCRYPTION_KEY missing from .env.example",
            "Add it so staff MFA encryption is configured")
    if "TRUST_PROXY_HOPS" not in env_example:
        add("warn", ".env.example", 0, "TRUST_PROXY_HOPS not documented",
            "Document it if the app sits behind a reverse proxy")
else:
    add("fail", ".env.example", 0, ".env.example is missing", "Create .env.example with required variables")

# ---------------------------------------------------------------------------
# 2. Express security baseline (per backend file)
# ---------------------------------------------------------------------------

xpowered_disabled_seen = False
helmet_used = False
cors_used = False
rate_limit_used = False
json_limit_seen = []
error_handler_seen = False

for path in backend_files:
    source = read_text(path) or ""
    basename = os.path.basename(path)

    scan_file([
        ("app.disable('x-powered-by')", re.compile(r'app\.disable\(\s*"x-powered-by"\s*\)'), "Present in server.mjs"),
    ], path, source)
    if re.search(r'app\.disable\(\s*"x-powered-by"\s*\)', source):
        xpowered_disabled_seen = True

    scan_file([
        ("helmet import", re.compile(r'import\s+.*\bhelmet\b.*from'), "Security headers middleware"),
        ("helmet() usage", re.compile(r'helmet\('), "Applies security headers"),
    ], path, source)
    if "helmet" in source:
        helmet_used = True

    scan_file([
        ("cors import", re.compile(r'\bcors\b')),
        ("cors middleware", re.compile(r'cors\(')),
    ], path, source)
    if "cors" in source:
        cors_used = True

    scan_file([
        ("express-rate-limit import", re.compile(r'express-rate-limit')),
        ("rateLimit usage", re.compile(r'rateLimit\(')),
    ], path, source)
    if "rate-limit" in source or "rateLimit" in source or "RateLimit" in source:
        rate_limit_used = True

    scan_file([
        ("large JSON body limit", re.compile(r'express\.json\(\s*\{[^}]*limit\s*:\s*"(?!(?:1kb|32kb|64b))[^"]*"')),
    ], path, source)

    scan_file([
        ("console.log of possible secret/token",
         re.compile(r'console\.log\(.*(?:password|token|secret|hash|key|credential)', re.I)),
    ], path, source)

    if re.search(r'\berror\s*,\s*_request\s*,\s*response\s*,\s*next\b|\berror\s*,\s*request\s*,\s*response\s*,\s*next\b', source):
        error_handler_seen = True

    # Cookie settings
    for match in re.finditer(r'Set-Cookie|setCookie|SetCookie', source):
        lineno = source.count("\n", 0, match.start()) + 1
        snippet = line_at(source, lineno)
        if "HttpOnly" not in snippet:
            add("warn", basename, lineno, f"Cookie set without HttpOnly: {snippet}", "Add HttpOnly to session cookies")
        if "SameSite" not in snippet:
            add("warn", basename, lineno, f"Cookie set without SameSite: {snippet}", "Add SameSite=Strict/Lax")
        if "Secure" not in snippet and "process.env.NODE_ENV" in snippet:
            add("warn", basename, lineno, f"Secure flag conditional on NODE_ENV: {snippet}", "Ensure Secure in production")

    # trust proxy
    if re.search(r'trust\s+proxy', source):
        add("warn", basename, 0, "trust proxy is enabled", "Confirm TRUST_PROXY_HOPS matches your reverse-proxy hop count")

# ---------------------------------------------------------------------------
# 3. server.mjs specifics
# ---------------------------------------------------------------------------

server = read_text(os.path.join(BACKEND_DIR, "server.mjs")) or ""
if server:
    if "app.disable" in server:
        xpowered_disabled_seen = True
    if "no-store" in server:
        pass  # good: API responses are not cached
    else:
        add("warn", "server.mjs", 0, "No Cache-Control no-store on API responses", "Add no-store to sensitive routes")
    if "express.static" in server:
        add("warn", "server.mjs", 0, "Serving static files from dist/", "Ensure dist/ contains only built, non-secret assets")

# ---------------------------------------------------------------------------
# 4. Authentication & sessions
# ---------------------------------------------------------------------------

auth_files = [os.path.join(BACKEND_DIR, f) for f in ("auth.mjs", "student-auth.mjs")]
for path in auth_files:
    source = read_text(path) or ""
    basename = os.path.basename(path)
    if not source:
        continue
    if re.search(r'strongPassword', source):
        pass  # good
    else:
        add("warn", basename, 0, "No strong password policy reference found", "Enforce length + complexity on password change/reset")
    if re.search(r'scrypt|argon2|bcrypt', source):
        pass  # good: hashed passwords
    else:
        add("fail", basename, 0, "No password hashing (scrypt/argon2/bcrypt) detected", "Hash passwords before storing")
    if re.search(r'sessionLifetime|session_lifetime|maxAge|Max-Age', source):
        pass  # good
    else:
        add("warn", basename, 0, "No explicit session lifetime found", "Set session/cookie Max-Age")

if not any(os.path.basename(p) in ("auth.mjs", "student-auth.mjs") for p in backend_files):
    add("fail", "backend", 0, "No authentication module (auth.mjs / student-auth.mjs) found", "Add an auth module")

# ---------------------------------------------------------------------------
# 5. Rate limiting
# ---------------------------------------------------------------------------

if not rate_limit_used:
    add("fail", "backend", 0, "No rate limiting (express-rate-limit) detected", "Add rate limits on auth, feedback, and visit routes")
else:
    # Check login routes specifically
    for path in backend_files:
        source = read_text(path) or ""
        if re.search(r'/api/auth|/api/staff|login', source) and re.search(r'rateLimit|rate-limit|loginRateLimit', source):
            break
    else:
        add("warn", "backend", 0, "Rate limiting exists but may not cover all login routes", "Apply login-specific rate limits")

# ---------------------------------------------------------------------------
# 6. SQL / database
# ---------------------------------------------------------------------------

for path in backend_files:
    source = read_text(path) or ""
    basename = os.path.basename(path)
    scan_file([
        ("possible raw SQL with interpolation",
         re.compile(r"(?:SELECT|INSERT|UPDATE|DELETE)[^;]*\$\{|`[^`]*\$\{", re.I)),
        ("possible string concatenation in SQL",
         re.compile(r'"(?:SELECT|INSERT|UPDATE|DELETE)[^"]*"\s*\+\s*[a-zA-Z_]\w*', re.I)),
    ], path, source)

# ---------------------------------------------------------------------------
# 7. package.json dependencies
# ---------------------------------------------------------------------------

if package_json:
    try:
        pkg = json.loads(package_json)
        deps = {**pkg.get("dependencies", {}), **pkg.get("devDependencies", {})}
        old_express = deps.get("express", "")
        if old_express and old_express.startswith("^4"):
            add("warn", "package.json", 0, f"Express version {old_express} (consider ^5 for current security fixes)", "Upgrade express")
        if "helmet" not in deps:
            add("fail", "package.json", 0, "helmet not a dependency", "Add helmet for security headers")
        if "express-rate-limit" not in deps:
            add("fail", "package.json", 0, "express-rate-limit not a dependency", "Add express-rate-limit")
        if "cors" not in deps:
            add("warn", "package.json", 0, "cors not a dependency", "Add cors if the API is called cross-origin")
        if "dotenv" not in deps:
            add("warn", "package.json", 0, "dotenv not a dependency", "Add dotenv for environment configuration")
    except json.JSONDecodeError:
        add("fail", "package.json", 0, "package.json is not valid JSON", "Fix package.json")
else:
    add("fail", "package.json", 0, "package.json not found", "Create package.json")

# ---------------------------------------------------------------------------
# 8. CORS
# ---------------------------------------------------------------------------

if not cors_used:
    add("warn", "backend", 0, "No CORS middleware detected", "Add cors and restrict allowed origins")
for path in backend_files:
    source = read_text(path) or ""
    if re.search(r'origin\s*:\s*\*', source):
        add("fail", os.path.basename(path), 0, "CORS allows all origins (*)", "Restrict CORS to specific origins")

# ---------------------------------------------------------------------------
# 9. Error handling
# ---------------------------------------------------------------------------

if not error_handler_seen:
    add("warn", "backend/server.mjs", 0, "No centralized Express error handler found", "Add an error-handling middleware that does not leak stack traces")
else:
    for path in backend_files:
        source = read_text(path) or ""
        if re.search(r'error\.stack|stack\s*', source):
            add("warn", os.path.basename(path), 0, "Error stack may be exposed in response", "Never send error.stack to the client")

# ---------------------------------------------------------------------------
# Report
# ---------------------------------------------------------------------------

fails = [f for f in findings if f[0] == "fail"]
warns = [f for f in findings if f[0] == "warn"]

print("=" * 70)
print("Chupi University - backend security audit")
print("=" * 70)
print(f"Files scanned: {len(backend_files)} backend modules")
print(f"Findings: {len(fails)} failure(s), {len(warns)} warning(s)")
print("-" * 70)

if fails:
    print("FAILURES")
    for _, file, line, message, hint in fails:
        print(f"  [FAIL] {file}:{line} - {message}")
        if hint:
            print(f"         hint: {hint}")
    print()

if warns:
    print("WARNINGS")
    for _, file, line, message, hint in warns:
        print(f"  [WARN] {file}:{line} - {message}")
        if hint:
            print(f"         hint: {hint}")
    print()

if not findings:
    print("No security findings. Good baseline - keep reviewing on every change.")
    print()

print("-" * 70)
print("Notes:")
print("  - This is a source scan, not a runtime firewall. It complements")
print("    scripts/sql_guard.py and manual penetration testing.")
print("  - Secrets are never read from .env by this script.")
print("=" * 70)

sys.exit(2 if fails else (1 if warns else 0))
