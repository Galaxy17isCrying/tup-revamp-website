#!/usr/bin/env python3
"""
Chupi University - request logging (backend, Python).

WSGI middleware that logs each request in Apache combined log format to a
stream (stderr by default). Mirrors the access-logging concern of the Node
API without depending on external packages.

Stdlib only.
"""

from __future__ import annotations

import sys
import time
from email.utils import formatdate
from typing import Callable, Iterable, Optional, TextIO, Tuple


class LoggingMiddleware:
    """WSGI middleware that logs requests in combined log format."""

    def __init__(self, app: Callable, stream: Optional[TextIO] = None):
        self.app = app
        self.stream = stream or sys.stderr

    def __call__(self, environ, start_response):
        start = time.time()
        status_holder = ["200 OK"]

        def logging_start_response(status, headers, exc_info=None):
            status_holder[0] = status
            return start_response(status, headers, exc_info)

        response = self.app(environ, logging_start_response)
        try:
            for chunk in response:
                yield chunk
        finally:
            if hasattr(response, "close"):
                response.close()
            self._write_log(environ, status_holder[0], start)

    def _write_log(self, environ, status, start):
        addr = environ.get("REMOTE_ADDR", "-")
        user = environ.get("REMOTE_USER", "-")
        method = environ.get("REQUEST_METHOD", "-")
        path = environ.get("PATH_INFO", "-")
        query = environ.get("QUERY_STRING", "")
        full_path = path + ("?" + query if query else "")
        proto = environ.get("SERVER_PROTOCOL", "-")
        ms = int((time.time() - start) * 1000)
        self.stream.write(
            f'{addr} - {user} [{formatdate(time.time(), usegmt=True)}] '
            f'"{method} {full_path} {proto}" {status} - ({ms}ms)\n'
        )
        self.stream.flush()


__all__ = ["LoggingMiddleware"]
