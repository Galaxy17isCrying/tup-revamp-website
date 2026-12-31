#!/usr/bin/env python3
"""
Chupi University - session helpers (backend, Python).

Token-based session utilities mirroring backend/auth.mjs (scrypt hashing,
secure cookies, token hashing) for use by Python services and admin scripts.

Stdlib only.
"""

from __future__ import annotations

import os
import secrets
import time
from hashlib import sha256
from typing import Optional

SESSION_LIFETIME_SECONDS = 7 * 24 * 60 * 60  # 7 days


def new_token() -> str:
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    return sha256(token.encode("utf-8")).hexdigest()


def set_cookie_header(name: str, token: str, path: str = "/",
                      secure: bool = False, same_site: str = "Strict") -> str:
    """Build a Set-Cookie header value (HttpOnly, SameSite)."""
    parts = [
        f"{name}={token}",
        f"Path={path}",
        "HttpOnly",
        f"SameSite={same_site}",
        f"Max-Age={SESSION_LIFETIME_SECONDS}",
    ]
    if secure:
        parts.append("Secure")
    return "; ".join(parts)


def clear_cookie_header(name: str, path: str = "/",
                        secure: bool = False) -> str:
    """Build a Set-Cookie header value that clears a cookie."""
    return (f"{name}=; Path={path}; HttpOnly; SameSite=Strict; "
            f"Max-Age=0{'; Secure' if secure else ''}")


def parse_cookie(cookie_header: Optional[str], name: str) -> Optional[str]:
    """Extract a single cookie value from a Cookie header string."""
    if not cookie_header:
        return None
    for part in cookie_header.split(";"):
        part = part.strip()
        if part.startswith(f"{name}="):
            return part[len(name) + 1:]
    return None


def constant_time_compare(a: str, b: str) -> bool:
    if len(a) != len(b):
        # Still hash both to avoid early-exit timing differences on length.
        sha256(a.encode("utf-8")).hexdigest()
        sha256(b.encode("utf-8")).hexdigest()
        return False
    return secrets.compare_digest(a.encode("utf-8"), b.encode("utf-8"))


def now_ts() -> int:
    return int(time.time())


def is_expired(expires_at: int) -> bool:
    return now_ts() > expires_at


__all__ = [
    "SESSION_LIFETIME_SECONDS", "new_token", "hash_token",
    "set_cookie_header", "clear_cookie_header", "parse_cookie",
    "constant_time_compare", "now_ts", "is_expired",
]
