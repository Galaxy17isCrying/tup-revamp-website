#!/usr/bin/env python3
"""
Chupi University - authentication middleware (backend, Python).

Decorators and helpers for protecting routes in the Python backup/WSGI
servers. Mirrors the intent of the Node require-student middleware.

Stdlib only.
"""

from __future__ import annotations

import os
import sys
from typing import Callable, Optional

_sys_path = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # backend/
if _sys_path not in sys.path:
    sys.path.insert(0, _sys_path)
from session import parse_cookie, hash_token  # noqa: E402


class AuthError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


def session_token_from_request(headers: dict, cookie_name: str = "session_token") -> Optional[str]:
    """Extract the session token from a WSGI environ or headers dict."""
    cookie_header = headers.get("HTTP_COOKIE") or headers.get("cookie") or ""
    return parse_cookie(cookie_header, cookie_name)


def require_session(get_session):
    """Decorator factory: require a valid session token cookie.

    ``get_session(token_hash)`` should return the session record or None.
    On success, sets ``environ["chupi.user"]`` to the session record.
    """
    def decorator(handler: Callable) -> Callable:
        def wrapper(environ, start_response):
            token = session_token_from_request(environ)
            if not token:
                return _unauthorized(start_response, "session required")
            session = get_session(hash_token(token))
            if not session:
                return _unauthorized(start_response, "invalid or expired session")
            environ["chupi.user"] = session
            return handler(environ, start_response)
        return wrapper
    return decorator


def require_role(allowed_roles):
    """Decorator factory: require the user to have one of the given roles."""
    def decorator(handler: Callable) -> Callable:
        def wrapper(environ, start_response):
            user = environ.get("chupi.user")
            if not user or user.get("role") not in allowed_roles:
                return _forbidden(start_response, "insufficient role")
            return handler(environ, start_response)
        return wrapper
    return decorator


def _unauthorized(start_response, message):
    body = f'{{"error":"{message}"}}'.encode("utf-8")
    start_response("401 Unauthorized", [
        ("Content-Type", "application/json; charset=utf-8"),
        ("Content-Length", str(len(body))),
        ("X-Backend", "python-wsgi"),
    ])
    return [body]


def _forbidden(start_response, message):
    body = f'{{"error":"{message}"}}'.encode("utf-8")
    start_response("403 Forbidden", [
        ("Content-Type", "application/json; charset=utf-8"),
        ("Content-Length", str(len(body))),
        ("X-Backend", "python-wsgi"),
    ])
    return [body]


__all__ = [
    "AuthError", "session_token_from_request", "require_session",
    "require_role",
]
