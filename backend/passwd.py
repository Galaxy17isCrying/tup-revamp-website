#!/usr/bin/env python3
"""
Chupi University - password security helpers (backend).

Reference implementation for password hashing and policy. It mirrors the
requirements of the Node backend (backend/auth.mjs: strongPassword + scrypt)
so the same policy can be enforced in Python tooling, admin scripts, and any
future Python service. Pure standard library - no bcrypt/argon2 C extension
required - which keeps it usable in locked-down environments.

Security notes
--------------
* Passwords are hashed with PBKDF2-HMAC-SHA256 (210,000 iterations, random
  16-byte salt). This is a defense-in-depth reference; the Node auth layer
  uses scrypt and remains the production path.
* Encoding format:  pbkdf2$iterations$salt$hash   (all hex except iterations)
* Comparisons use hmac.compare_digest (timing-safe).
* Never log or return a password. This module only ever handles hashes.
"""

import hashlib
import hmac
import os
import re
import sys

# OWASP-style minimum: at least 10 characters, recommend 12+.
MIN_LENGTH = 10
RECOMMENDED_LENGTH = 12
PBKDF2_ITERATIONS = 210_000
SALT_BYTES = 16
HASH_BYTES = 32
ALGORITHM = "pbkdf2"

# ---------------------------------------------------------------------------
# Hashing
# ---------------------------------------------------------------------------

def hash_password(password: str) -> str:
    """Return a storable encoded hash: pbkdf2$iterations$salt$hash."""
    if not isinstance(password, str) or not password:
        raise ValueError("password must be a non-empty string")
    salt = os.urandom(SALT_BYTES)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt,
                             PBKDF2_ITERATIONS, dklen=HASH_BYTES)
    return f"{ALGORITHM}${PBKDF2_ITERATIONS}${salt.hex()}${dk.hex()}"


def verify_password(password: str, encoded_hash: str) -> bool:
    """Timing-safe verify. Returns False for malformed hashes."""
    if not password or not encoded_hash:
        return False
    try:
        parts = encoded_hash.split("$")
        if len(parts) != 4 or parts[0] != ALGORITHM:
            return False
        _, iterations_s, salt_s, hash_s = parts
        iterations = int(iterations_s)
        salt = bytes.fromhex(salt_s)
        expected = bytes.fromhex(hash_s)
    except (ValueError, AttributeError):
        return False
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt,
                             iterations, dklen=len(expected))
    return hmac.compare_digest(expected, dk)


def needs_rehash(encoded_hash: str) -> bool:
    """True if the stored hash uses outdated parameters."""
    try:
        parts = encoded_hash.split("$")
        return len(parts) == 4 and parts[0] == ALGORITHM and int(parts[1]) < PBKDF2_ITERATIONS
    except (ValueError, AttributeError):
        return True


# ---------------------------------------------------------------------------
# Password policy
# ---------------------------------------------------------------------------

_UPPER = re.compile(r"[A-Z]")
_LOWER = re.compile(r"[a-z]")
_DIGIT = re.compile(r"\d")
_SYMBOL = re.compile(r"[^A-Za-z0-9]")
_WHITESPACE = re.compile(r"\s")


def password_errors(password: str, *, min_length: int = MIN_LENGTH) -> list:
    """Return a list of human-readable policy violations (empty = valid)."""
    errors = []
    if not isinstance(password, str):
        return ["password must be a string"]
    if not password:
        return ["password is required"]
    if len(password) < min_length:
        errors.append(f"at least {min_length} characters (currently {len(password)})")
    if len(password) > 128:
        errors.append("no longer than 128 characters")
    if _WHITESPACE.search(password):
        errors.append("must not contain spaces")
    if not _UPPER.search(password):
        errors.append("include at least one uppercase letter")
    if not _LOWER.search(password):
        errors.append("include at least one lowercase letter")
    if not _DIGIT.search(password):
        errors.append("include at least one digit")
    if not _SYMBOL.search(password):
        errors.append("include at least one symbol (e.g. ! @ # $)")
    return errors


def strong_password(password: str) -> bool:
    """Mirror of backend/auth.mjs strongPassword (12+ chars, 4 classes)."""
    return not password_errors(password, min_length=RECOMMENDED_LENGTH)


# ---------------------------------------------------------------------------
# Common-password / breach-style list
# ---------------------------------------------------------------------------

_COMMON_PASSWORDS = {
    "password", "123456", "123456789", "12345678", "1234567", "12345",
    "qwerty", "abc123", "monkey", "dragon", "master", "login", "welcome",
    "letmein", "admin", "root", "toor", "changeme", "password1", "admin123",
    "root123", "test", "testing", "guest", "chupi", "chupi123", "university",
    "student", "teacher", "staff", "registrar", "dean", "engineer",
}

COMMON_PASSWORD_VARIANTS = {
    "password1!", "Password1", "Password123", "Welcome1", "Admin1!",
    "Chupi123!", "University1", "Student1", "Teacher1",
}

def is_common_password(password: str) -> bool:
    """True if the password appears on a small internal common-password list."""
    low = password.lower().strip()
    if low in _COMMON_PASSWORDS:
        return True
    if low in {p.lower() for p in COMMON_PASSWORD_VARIANTS}:
        return True
    # Reject trivial keyboard/sequential runs of length 4+.
    for i in range(len(low) - 3):
        window = low[i:i + 4]
        if window in ("abc", "bcd", "cde", "def", "efg", "fgh", "ghi", "hij",
                      "ijk", "jkl", "klm", "lmn", "mno", "nop", "opq", "pqr",
                      "qrs", "rst", "stu", "tuv", "uvw", "vwx", "wxy", "xyz",
                      "1234", "2345", "3456", "4567", "5678", "6789", "7890",
                      "dcba", "cba", "4321", "qwer", "werq", "asdf", "zxcv"):
            return True
    return False


def password_strength_report(password: str) -> dict:
    """A dict summary for UI/CLI feedback: score 0-4 and list of issues."""
    issues = password_errors(password)
    score = 4
    if len(password) < RECOMMENDED_LENGTH:
        score -= 1
    if issues:
        score -= min(len(issues), 3)
    score = max(0, min(4, score))
    if is_common_password(password):
        score = 0
        issues.append("password is too common")
    return {
        "score": score,
        "level": ["weak", "fair", "good", "strong", "very strong"][score],
        "issues": issues,
        "valid": score >= 3 and not issues,
    }


# ---------------------------------------------------------------------------
# Password history (reuse prevention)
# ---------------------------------------------------------------------------

class PasswordHistory:
    """In-memory history of previous encoded hashes to prevent reuse."""

    def __init__(self, limit: int = 5):
        self.limit = max(1, limit)
        self._history: list = []

    def contains(self, password: str) -> bool:
        for encoded in self._history:
            if verify_password(password, encoded):
                return True
        return False

    def add(self, encoded_hash: str):
        self._history.insert(0, encoded_hash)
        self._history = self._history[: self.limit]

    def __len__(self):
        return len(self._history)


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def _main(argv=None):
    import argparse
    parser = argparse.ArgumentParser(description="Check a password against Chupi University policy.")
    parser.add_argument("password", nargs="?", help="Password to check (hidden prompt if omitted)")
    parser.add_argument("--hash", action="store_true", help="Print the encoded hash and exit")
    args = parser.parse_args(argv)

    if args.password is None:
        import getpass
        password = getpass.getpass("Password: ")
    else:
        password = args.password

    report = password_strength_report(password)
    common = is_common_password(password)
    if args.hash:
        print(hash_password(password))
        return 0

    print(f"Strength: {report['level']} (score {report['score']}/4)")
    if common:
        print("NOTE: password appears on the common-password list.")
    if report["issues"]:
        print("Issues:")
        for issue in report["issues"]:
            print(f"  - {issue}")
    if report["valid"] and not common:
        print("OK: password meets Chupi University policy.")
        return 0
    return 1


if __name__ == "__main__":
    sys.exit(_main(sys.argv[1:]))
