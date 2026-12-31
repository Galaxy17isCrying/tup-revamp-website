#!/usr/bin/env python3
"""
Chupi University - request timeout middleware (backend, Python).

WSGI middleware that applies a per-request timeout by running the inner app
in a thread and joining with a deadline. Intended for the Python backup/WSGI
servers so a slow backend cannot hang a worker indefinitely.

Stdlib only.
"""

from __future__ import annotations

from typing import Callable, Iterable, Optional, Tuple


class TimeoutMiddleware:
    """WSGI middleware that enforces a request timeout (seconds)."""

    def __init__(self, app: Callable, timeout_seconds: float = 30.0):
        self.app = app
        self.timeout_seconds = float(timeout_seconds)

    def __call__(self, environ, start_response):
        import threading

        result_holder: list = []
        error_holder: list = []

        def target():
            try:
                captured = []

                def capture_start_response(status, headers, exc_info=None):
                    captured.append((status, headers))
                    return captured.append  # dummy write callable

                iterable = self.app(environ, capture_start_response)
                result_holder.append((captured, iterable))
            except Exception as exc:  # noqa: BLE001
                error_holder.append(exc)

        thread = threading.Thread(target=target, daemon=True)
        thread.start()
        thread.join(self.timeout_seconds)

        if thread.is_alive():
            # Request timed out; cannot safely kill the thread, but we return
            # a 504 to the client without waiting for the inner app.
            body = b'{"error":"request timeout"}'
            start_response("504 Gateway Timeout", [
                ("Content-Type", "application/json; charset=utf-8"),
                ("Content-Length", str(len(body))),
                ("X-Backend", "python-wsgi"),
            ])
            return [body]

        if error_holder:
            raise error_holder[0]

        captured, iterable = result_holder[0]
        status, headers = captured[0]

        def wrapped_iterable():
            try:
                for chunk in iterable:
                    yield chunk
            finally:
                if hasattr(iterable, "close"):
                    iterable.close()

        start_response(status, headers)
        return wrapped_iterable()


__all__ = ["TimeoutMiddleware"]
