#!/usr/bin/env python3
"""
Chupi University - CORS middleware (backend, Python).

A minimal CORS handling helper for the Python backup/WSGI servers. Mirrors
the intent of the Node cors middleware (backend/middleware/cors.mjs): restrict
allowed origins and set the appropriate response headers.

Stdlib only.
"""

from __future__ import annotations

from typing import Optional, Sequence


def cors_headers(origin: Optional[str],
                 allowed_origins: Sequence[str],
                 allow_credentials: bool = False) -> dict:
    """Return the CORS response headers for a request origin.

    If the origin is not in ``allowed_origins``, no Access-Control-Allow-Origin
    header is returned (effectively blocking cross-origin access).
    """
    headers: dict = {
        "Vary": "Origin",
    }
    if origin and origin in allowed_origins:
        headers["Access-Control-Allow-Origin"] = origin
        if allow_credentials:
            headers["Access-Control-Allow-Credentials"] = "true"
    headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
    headers["Access-Control-Max-Age"] = "600"
    return headers


def preflight_response(allowed_origins: Sequence[str],
                       origin: Optional[str] = None) -> dict:
    """Headers for a CORS preflight (OPTIONS) response."""
    headers = cors_headers(origin, allowed_origins)
    headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    return headers


__all__ = ["cors_headers", "preflight_response"]
