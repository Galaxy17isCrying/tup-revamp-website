#!/usr/bin/env python3
"""
Chupi University - security headers (backend, Python).

Security-related HTTP response headers for the Python backup/WSGI servers,
mirroring the intent of the Node helmet middleware (backend/middleware/security.mjs).

Stdlib only.
"""

from __future__ import annotations

from typing import Optional


def security_headers(content_security_policy: Optional[dict] = None) -> dict:
    """Return a dictionary of security response headers."""
    csp = content_security_policy or {
        "default-src": ["'self'"],
        "style-src-attr": ["'unsafe-inline'"],
        "img-src": ["'self'", "data:", "https://covers.openlibrary.org"],
    }
    csp_value = "; ".join(
        f"{key} {' '.join(values)}" for key, values in csp.items()
    )
    return {
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
        "Referrer-Policy": "no-referrer",
        "Content-Security-Policy": csp_value,
        "X-XSS-Protection": "1; mode=block",
    }


__all__ = ["security_headers"]
