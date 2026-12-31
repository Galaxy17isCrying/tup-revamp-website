#!/usr/bin/env python3
"""
Chupi University - WSGI content server (backend, Python).

A small WSGI application that serves the same /api/content and /api/health
endpoints as the Node API, using the Python content service. Intended to run
behind any WSGI-capable server (gunicorn, waitress, uWSGI) or Python's
built-in wsgiref.simple_server for local fallback use.

Stdlib only (plus the project's content_service module).

Usage
-----
    python backend/server_wsgi.py              # run wsgiref on port 4569
    PORT=4590 python backend/server_wsgi.py

Endpoints
---------
    GET /api/health      -> { "status": "ok", "server": "python-wsgi" }
    GET /api/content     -> full site content payload
    GET /api/colleges    -> college list
    GET /api/college/<code> -> single college
    GET /                -> index of endpoints
"""

from __future__ import annotations

import json
import os
import sys
from http.server import wsgiref  # noqa: F401  (kept for documentation)

# Make the project's backend importable when run as a script.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from content_service import (  # noqa: E402
    content_payload, colleges, college_by_code,
)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_PORT = int(os.environ.get("PORT", "4569"))
DEFAULT_HOST = os.environ.get("HOST", "127.0.0.1")


def _json_response(status, payload):
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    return status, [
        ("Content-Type", "application/json; charset=utf-8"),
        ("Content-Length", str(len(body))),
        ("X-Content-Type-Options", "nosniff"),
        ("X-Backend", "python-wsgi"),
        ("Cache-Control", "no-store"),
    ], body


def _not_found():
    body = b'{"error":"not found"}'
    return 404, [
        ("Content-Type", "application/json; charset=utf-8"),
        ("Content-Length", str(len(body))),
    ], body


def application(environ, start_response):
    """WSGI application callable."""
    path = environ.get("PATH_INFO", "").rstrip("/")
    method = environ.get("REQUEST_METHOD", "GET")

    if method != "GET":
        status, headers, body = _not_found()
        start_response(f"{status}", headers)
        return [body]

    if path == "" or path == "/":
        payload = {
            "endpoints": [
                "/api/health",
                "/api/content",
                "/api/colleges",
                "/api/college/<code>",
            ],
            "server": "python-wsgi",
        }
        status, headers, body = _json_response(200, payload)

    elif path == "/api/health":
        status, headers, body = _json_response(200, {
            "status": "ok", "server": "python-wsgi",
        })

    elif path == "/api/content":
        status, headers, body = _json_response(200, content_payload())

    elif path == "/api/colleges":
        status, headers, body = _json_response(200, {
            "colleges": colleges(), "server": "python-wsgi",
        })

    elif path.startswith("/api/college/"):
        code = path[len("/api/college/"):]
        college = college_by_code(code)
        if college is None:
            status, headers, body = _json_response(404, {
                "error": f"college {code} not found",
            })
        else:
            status, headers, body = _json_response(200, {
                "college": college, "server": "python-wsgi",
            })

    else:
        status, headers, body = _not_found()

    start_response(f"{status}", headers)
    return [body]


def run_server(port=DEFAULT_PORT, host=DEFAULT_HOST):
    """Run a wsgiref.simple_server instance (development only)."""
    from wsgiref.simple_server import make_server
    httpd = make_server(host, port, application)
    print(f"Chupi University WSGI content server: http://{host}:{port}")
    print("  Serving /api/health, /api/content, /api/colleges, /api/college/<code>")
    print("  Ctrl+C to stop.")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down.")
        httpd.server_close()


if __name__ == "__main__":
    import sys as _sys
    port = DEFAULT_PORT
    host = DEFAULT_HOST
    for arg in _sys.argv[1:]:
        if arg.startswith("--port="):
            port = int(arg.split("=", 1)[1])
        elif arg.startswith("--host="):
            host = arg.split("=", 1)[1]
    run_server(port=port, host=host)
