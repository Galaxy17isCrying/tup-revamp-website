#!/usr/bin/env python3
"""
Chupi University - Python fallback (backup) web server.

Purpose
-------
Keep the public university site reachable when the React/Vite frontend, or its
JavaScript bundle, fails to load. This server reads the same data/*.yml files
the Node API consumes and renders complete HTML pages on the server, so
visitors see a working site without any client-side JavaScript.

It depends ONLY on the Python standard library. That is deliberate: a backup
system must still start when Node, npm, or pip packages are unavailable.

Usage
-----
    python backend/backup_server.py          # port 4568 by default
    PORT=4590 python backend/backup_server.py

Environment
-----------
    PORT             TCP port to listen on (default 4568).
    PROJECT_ROOT     Project folder (default: parent of backend/).
    NODE_API_URL     Origin of the Node API for /api proxying (optional).
    BACKUP_MODE      "on" renders a visible fallback-mode banner on every page.
"""

import gzip
import html as html_mod
import json
import mimetypes
import os
import re
import signal
import socket
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, unquote, urlparse

# ---------------------------------------------------------------------------
# Paths
# ---------------------------------------------------------------------------
BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.environ.get("PROJECT_ROOT") or os.path.dirname(BACKEND_DIR)
DATA_DIR = os.path.join(PROJECT_ROOT, "data")
DIST_DIR = os.path.join(PROJECT_ROOT, "dist")
BACKUP_DIR = os.path.join(DIST_DIR, "backup")
DEFAULT_PORT = int(os.environ.get("PORT", "4568"))
BACKUP_MODE = os.environ.get("BACKUP_MODE", "").lower() in ("1", "true", "yes", "on")
SITE_NAME = "Chupi University - Manila"
SITE_TAGLINE = "Recognized excellence in engineering and technology education."

# ---------------------------------------------------------------------------
# YAML parsing (shared stdlib subset parser)
# ---------------------------------------------------------------------------
sys.path.insert(0, os.path.join(PROJECT_ROOT, "scripts"))
from yaml_subset import parse_file as _parse_file  # noqa: E402

_DATA_CACHE = {}
_CACHE_MTIME = {}


def _load(name):
    path = os.path.join(DATA_DIR, name)
    try:
        mtime = os.path.getmtime(path)
    except OSError:
        return None
    if _CACHE_MTIME.get(name) == mtime and name in _DATA_CACHE:
        return _DATA_CACHE[name]
    data = _parse_file(path) if os.path.isfile(path) else None
    _DATA_CACHE[name] = data
    _CACHE_MTIME[name] = mtime
    return data


# ---------------------------------------------------------------------------
# Data layer
# ---------------------------------------------------------------------------

def colleges():
    return _load("colleges.yml") or []


def college_by_code(code):
    for college in colleges():
        if college.get("code") == code:
            return college
    return None


def announcements():
    data = _load("announcements.yml") or []
    return sorted(data, key=lambda a: a.get("iso", ""), reverse=True)


def site_info():
    return _load("site.yml") or {}


def term_info():
    return _load("term.yml") or {}


def nav_items():
    return _load("nav.yml") or []


def advisory():
    return [a for a in announcements() if a.get("adv")]


def content_payload():
    """Mirror the shape of the Node /api/content endpoint so the backup can
    stand in for it when the Node API is down."""
    return {
        "site": site_info(),
        "term": term_info(),
        "nav": nav_items(),
        "colleges": colleges(),
        "announcements": announcements(),
        "advisory": advisory(),
        "backup": True,
        "server": "python-fallback",
    }


# ---------------------------------------------------------------------------
# HTML helpers (mini template engine, stdlib only)
# ---------------------------------------------------------------------------

def esc(value):
    """HTML-escape a value."""
    if value is None:
        return ""
    return html_mod.escape(str(value), quote=True)


def page(title, body_html, extra_css="", active="/", fallback=True):
    """Wrap body HTML in a complete document."""
    banner = ""
    if fallback and BACKUP_MODE:
        banner = (
            '<div class="fallback-banner">'
            '<strong>Fallback mode.</strong> The JavaScript frontend could not '
            'be loaded, so you are viewing the Python backup server '
            '(<code>backend/backup_server.py</code>). '
            '<a href="/health">Health check</a> | '
            '<a href="/content">Site content (JSON)</a>'
            "</div>"
        )
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>{esc(title)} | {esc(SITE_NAME)}</title>
<meta name="description" content="{esc(SITE_TAGLINE)}" />
<link rel="icon" type="image/png" href="/images/crest-3d.png" />
<style>
{_BASE_CSS}
{extra_css}
</style>
</head>
<body>
{esc(SITE_NAME)}<header class="site-header">
  <div class="header-inner">
    <a class="brand" href="/">{esc(SITE_NAME)}</a>
    <nav class="nav">
      <a href="/" class="{'active' if active == '/' else ''}">Home</a>
      <a href="/colleges" class="{'active' if active == '/colleges' else ''}">Colleges</a>
      <a href="/admissions" class="{'active' if active == '/admissions' else ''}">Admission</a>
      <a href="/about" class="{'active' if active == '/about' else ''}">About</a>
      <a href="/health" class="{'active' if active == '/health' else ''}">Health</a>
    </nav>
    <span class="mode-tag">{'BACKUP' if BACKUP_MODE else 'live'}</span>
  </div>
  {banner}
</header>
<main class="page-body">
{body_html}
</main>
<footer class="site-footer">
  <p>{esc(SITE_NAME)} &mdash; served by Python backup server &bull;
  <a href="/content">site content (JSON)</a> &bull;
  <a href="/health">health</a></p>
</footer>
</body>
</html>"""


_BASE_CSS = """
* { box-sizing: border-box; }
body { margin: 0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
       color: #1a1a1a; background: #f7f5f0; line-height: 1.5; }
.site-header { background: #7b1126; color: #fff; padding: 14px 0; }
.header-inner { max-width: 1000px; margin: 0 auto; padding: 0 20px;
                display: flex; align-items: center; gap: 22px; flex-wrap: wrap; }
.brand { font-weight: 800; font-size: 1.25rem; text-decoration: none; color: #f4c542; }
.nav a { text-decoration: none; color: #e8dccb; margin-left: 18px; font-size: 0.95rem; }
.nav a.active, .nav a:hover { color: #fff; text-decoration: underline; }
.mode-tag { margin-left: auto; font-size: 0.75rem; letter-spacing: 0.06em;
            text-transform: uppercase; padding: 2px 8px; border-radius: 10px;
            background: rgba(255,255,255,0.12); color: #fff; }
.fallback-banner { background: #b3261e; color: #fff; padding: 8px 20px; font-size: 0.9rem;
                   display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
.fallback-banner a { color: #f4c542; text-decoration: underline; }
.page-body { max-width: 1000px; margin: 24px auto; padding: 0 20px; }
h1 { font-size: 1.75rem; margin: 0 0 10px; color: #7b1126; }
h2 { font-size: 1.3rem; margin: 24px 0 10px; color: #7b1126; }
p { margin: 0 0 12px; }
a { color: #1d4e89; text-decoration: underline; }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; }
.card { background: #fff; border: 1px solid #d9d2c4; border-radius: 10px;
        padding: 16px; display: flex; flex-direction: column; }
.card h3 { margin-top: 0; font-size: 1.05rem; margin-bottom: 8px; }
.card .tag { font-size: 0.7rem; text-transform: uppercase; letter-spacing: 0.08em;
             color: #7b1126; font-weight: 700; }
ul { margin: 6px 0 12px 18px; padding: 0; }
li { margin: 4px 0; }
table { width: 100%; border-collapse: collapse; margin: 10px 0 18px; }
th, td { border: 1px solid #c9c2b4; padding: 6px 8px; text-align: left; font-size: 0.9rem; }
th { background: #efe9dc; }
.badge { display: inline-block; font-size: 0.72rem; padding: 2px 8px; border-radius: 10px;
         background: #e8dccb; color: #7b1126; margin-right: 6px; }
.code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; background: #eef1f5;
        padding: 2px 6px; border-radius: 4px; font-size: 0.88rem; }
.muted { color: #5a554b; font-size: 0.9rem; }
.pre-wrap { white-space: pre-wrap; background: #eef1f5; border: 1px solid #d9d2c4;
            border-radius: 8px; padding: 12px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
            font-size: 0.85rem; overflow: auto; }
"""

# ---------------------------------------------------------------------------
# Page renderers
# ---------------------------------------------------------------------------

def render_home():
    info = site_info()
    terms = term_info()
    adv = advisory()
    hero = f'<p class="muted">{esc(info.get("hero_alt", SITE_TAGLINE))}</p>' if info.get("hero_alt") else ""
    rows = []
    for a in adv[:5]:
        rows.append(
            f"<tr><td>{esc(a.get('date',''))}</td>"
            f"<td><span class='badge'>{esc(a.get('tag',''))}</span></td>"
            f"<td>{esc(a.get('title',''))}</td></tr>"
        )
    advisory_html = ("".join(rows) if rows else
                     "<tr><td colspan='3'>No active advisories.</td></tr>")
    body = f"""
{hero}
<h2>Advisories</h2>
<table>
  <thead><tr><th>Date</th><th>Tag</th><th>Notice</th></tr></thead>
  <tbody>{advisory_html}</tbody>
</table>
<h2>Colleges</h2>
<div class="grid">
"""
    for college in colleges():
        color = college.get("color") or "#7b1126"
        body += f"""
  <div class="card" style="border-top: 4px solid {esc(color)};">
    <div class="tag">{esc(college.get('code',''))}</div>
    <h3>{esc(college.get('name',''))}</h3>
    <p class="muted">{esc(college.get('tagline',''))}</p>
    <p>{len(college.get('programs') or [])} programs</p>
    <a href="/college/{esc(college.get('code',''))}">View college &rarr;</a>
  </div>
"""
    body += f"""
</div>
<p class="muted">Academic year: {esc(terms.get('sy',''))}, term {esc(terms.get('term',''))}.
Serving from the <span class="code">Python backup server</span>.</p>
"""
    return page("Home", body, active="/")


def render_colleges():
    items = ""
    for college in colleges():
        color = college.get("color") or "#7b1126"
        officials = ""
        for o in (college.get("officials") or []):
            officials += (f"<li><strong>{esc(o.get('role',''))}</strong>: "
                          f"{esc(o.get('name',''))}"
                          + (f" ({esc(o.get('dept',''))})" if o.get('dept') else "")
                          + "</li>")
        items += f"""
  <div class="card" style="border-top: 4px solid {esc(color)};">
    <div class="tag">{esc(college.get('code',''))}</div>
    <h2>{esc(college.get('name',''))}</h2>
    <p>{esc(college.get('tagline',''))}</p>
    <p class="muted">Dean: {esc(college.get('dean',''))}</p>
    <h3>Programs</h3>
    <ul>{''.join(f'<li>{esc(p)}</li>' for p in (college.get('programs') or []))}</ul>
    <h3>Officials</h3>
    <ul>{officials or '<li>none listed</li>'}</ul>
    <h3>Mission</h3><p>{esc(college.get('mission',''))}</p>
    <h3>Vision</h3><p>{esc(college.get('vision',''))}</p>
  </div>
"""
    body = f"""
<h2>Colleges</h2>
<p>Six colleges, server-rendered by the Python backup server.</p>
<div class="grid">{items}</div>
"""
    return page("Colleges", body, active="/colleges")


def render_college(code):
    college = college_by_code(code)
    if not college:
        return render_not_found()
    color = college.get("color") or "#7b1126"
    history = ""
    for h in (college.get("history") or []):
        history += (f"<tr><td>{esc(h.get('year',''))}</td><td><strong>{esc(h.get('title',''))}</strong></td>"
                    f"<td>{esc(h.get('text',''))}</td></tr>")
    values = ""
    for v in (college.get("values") or []):
        values += f"<span class='badge'>{esc(v)}</span>"
    goals = ""
    for g in (college.get("goals") or []):
        goals += f"<li>{esc(g)}</li>"
    body = f"""
<h2 style="border-left: 5px solid {esc(color)}; padding-left: 10px;">
  {esc(college.get('name',''))}
</h2>
<div class="tag">{esc(college.get('code',''))}</div>
<p style="font-size:1.1rem;color:#7b1126;"><em>{esc(college.get('tagline',''))}</em></p>
<p class="muted">Dean: {esc(college.get('dean',''))} &bull; Style: {esc(college.get('style',''))}</p>
<h3>Programs</h3>
<ul>{''.join(f'<li>{esc(p)}</li>' for p in (college.get('programs') or []))}</ul>
<h3>History</h3>
<table><thead><tr><th>Year</th><th>Title</th><th>Event</th></tr></thead>
<tbody>{history or '<tr><td colspan="3">No history entries.</td></tr>'}</tbody></table>
<h3>Goals</h3><ul>{goals or '<li>none listed</li>'}</ul>
<h3>Values</h3><p>{values or '<span class="muted">none listed</span>'}</p>
<h3>Officials</h3>
<ul>{''.join(f"<li><strong>{esc(o.get('role',''))}</strong>: {esc(o.get('name',''))}"
             + (f" ({esc(o.get('dept',''))})" if o.get('dept') else "") + "</li>"
             for o in (college.get('officials') or [])) or '<li>none listed</li>'}</ul>
<h3>Mission</h3><p>{esc(college.get('mission',''))}</p>
<h3>Vision</h3><p>{esc(college.get('vision',''))}</p>
<p class="muted"><a href="/colleges">&larr; Back to colleges</a></p>
"""
    return page(college.get("name", code), body, active=f"/college/{code}")


def render_admissions():
    body = """
<h2>Admission</h2>
<p>Server-rendered by the Python backup server. Full applicant forms live on the
main React frontend; this fallback page lists the admission path.</p>
<h3>How to apply</h3>
<ol>
  <li>Choose a program and campus.</li>
  <li>Prepare requirements (photo, birth certificate, report card, good moral).</li>
  <li>Submit the application and pay the fee.</li>
  <li>Take the entrance exam when scheduled.</li>
  <li>Wait for qualification and enrollment.</li>
</ol>
<h3>Application types</h3>
<ul>
  <li>Freshman</li>
  <li>Transfer</li>
  <li>Graduate</li>
</ul>
<p class="muted"><a href="/">Back to home</a></p>
"""
    return page("Admission", body, active="/admissions")


def render_about():
    info = site_info()
    terms = term_info()
    body = f"""
<h2>About</h2>
<p>{esc(SITE_TAGLINE)}</p>
<p>This page is served by the <span class="code">Python backup server</span>
(backend/backup_server.py). It renders the same data/*.yml files the Node API
uses, so the public site stays online even when the React frontend or its
JavaScript bundle fails to load.</p>
<h3>Academic term</h3>
<table>
  <tr><th>School year</th><td>{esc(terms.get('sy',''))}</td></tr>
  <tr><th>Term</th><td>{esc(terms.get('term',''))}</td></tr>
</table>
<h3>Colleges</h3>
<ul>{''.join(f'<li><strong>{esc(c.get("name",""))}</strong> ({esc(c.get("code",""))})</li>' for c in colleges())}</ul>
<p class="muted"><a href="/">Back to home</a></p>
"""
    return page("About", body, active="/about")


def render_content():
    """JSON mirror of /api/content for API fallback."""
    payload = content_payload()
    return json.dumps(payload, ensure_ascii=False, indent=2) + "\n"


def render_health():
    checks = {
        "status": "ok",
        "server": "python-fallback",
        "data_dir": DATA_DIR,
        "colleges_loaded": len(colleges()),
        "backup_mode": BACKUP_MODE,
    }
    return json.dumps(checks, ensure_ascii=False, indent=2) + "\n"


def render_not_found():
    body = """
<h2>Page not found</h2>
<p>The requested path is not available on the Python backup server.</p>
<p><a href="/">Go home</a> &bull; <a href="/health">Health check</a></p>
"""
    return page("Not found", body, fallback=True)


# ---------------------------------------------------------------------------
# Request handler
# ---------------------------------------------------------------------------

class FallbackHandler(BaseHTTPRequestHandler):
    server_version = "ChupiBackup/1.0"
    protocol_version = "HTTP/1.0"

    def log_message(self, fmt, *args):
        sys.stderr.write("%s - - [%s] %s\n" %
                         (self.client_address[0],
                          self.log_date_time_string(),
                          fmt % args))

    def _send(self, status, body, content_type="text/html; charset=utf-8",
              extra_headers=None, gzip_ok=True):
        if isinstance(body, str):
            body = body.encode("utf-8")
        headers = {
            "Content-Type": content_type,
            "Content-Length": str(len(body)),
            "X-Content-Type-Options": "nosniff",
            "X-Frame-Options": "DENY",
            "X-Backend": "python-fallback",
            "Cache-Control": "no-store",
        }
        if extra_headers:
            headers.update(extra_headers)
        self.send_response(status)
        for key, val in headers.items():
            self.send_header(key, val)
        if gzip_ok and self.headers.get("Accept-Encoding", "") and "gzip" in self.headers.get("Accept-Encoding", ""):
            body = gzip.compress(body)
            self.send_header("Content-Encoding", "gzip")
            self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _not_found(self, message="Not found"):
        self._send(404, page("Not found",
                             f"<h2>{message}</h2><p><a href='/'>Go home</a></p>"))

    def _route(self):
        parsed = urlparse(self.path)
        path = unquote(parsed.path)
        query = parse_qs(parsed.query)

        # JSON API mirrors (so the backup can replace /api endpoints)
        if path == "/content":
            self._send(200, render_content(), "application/json")
            return True
        if path == "/health":
            self._send(200, render_health(), "application/json")
            return True

        # Static files from dist/ (images, css, JS assets)
        if path.startswith("/static/") or path.startswith("/images/") or path.startswith("/src/") \
           or path.endswith(".css") or path.endswith(".js") or path.endswith(".png") \
           or path.endswith(".jpg") or path.endswith(".svg") or path.endswith(".ico"):
            self._serve_static(path)
            return True

        if path == "/favicon.ico":
            self._serve_static("/images/crest-3d.png")
            return True

        if path == "/" or path.startswith("/colleges") or path.startswith("/college/") \
           or path.startswith("/admissions") or path.startswith("/about"):
            return False  # handled by page renderers below

        return None  # not found

    def _serve_static(self, url_path):
        rel = url_path.lstrip("/")
        candidates = []
        if rel.startswith("static/"):
            candidates.append(os.path.join(DIST_DIR, rel[len("static/"):]))
        if rel.startswith("images/"):
            candidates.append(os.path.join(PROJECT_ROOT, "frontend", rel))
            candidates.append(os.path.join(DIST_DIR, rel))
        candidates.append(os.path.join(DIST_DIR, rel))
        candidates.append(os.path.join(PROJECT_ROOT, rel))

        dist_real = os.path.realpath(DIST_DIR)
        root_real = os.path.realpath(PROJECT_ROOT)
        for candidate in candidates:
            real = os.path.realpath(candidate)
            base = dist_real if real.startswith(dist_real) else root_real
            # Path traversal guard.
            if not (real == base or real.startswith(base + os.sep)):
                continue
            if os.path.isfile(real):
                mime, _ = mimetypes.guess_type(real)
                with open(real, "rb") as handle:
                    data = handle.read()
                self._send(200, data, mime or "application/octet-stream", gzip_ok=False)
                return
        self._send(404, page("Not found", "<h2>File not found</h2>"))

    def do_GET(self):
        handled = self._route()
        if handled is True:
            return
        if handled is False:
            # Page routes
            parsed = urlparse(self.path)
            path = unquote(parsed.path)
            if path == "/":
                self._send(200, render_home())
            elif path == "/colleges":
                self._send(200, render_colleges())
            elif path.startswith("/college/"):
                code = path[len("/college/"):].strip("/")
                self._send(200, render_college(code))
            elif path == "/admissions":
                self._send(200, render_admissions())
            elif path == "/about":
                self._send(200, render_about())
            else:
                self._not_found()
            return
        self._not_found()

    def do_HEAD(self):
        self.do_GET()


# ---------------------------------------------------------------------------
# Server lifecycle
# ---------------------------------------------------------------------------

class BackupServer:
    def __init__(self, port=DEFAULT_PORT, host="127.0.0.1"):
        self.port = port
        self.host = host
        self.httpd = None
        self._stop = threading.Event()

    def start(self):
        self.httpd = ThreadingHTTPServer((self.host, self.port), FallbackHandler)
        self.httpd.timeout = 0.5
        print(f"Chupi University Python backup server: http://{self.host}:{self.port}", flush=True)
        print(f"  PROJECT_ROOT = {PROJECT_ROOT}", flush=True)
        print(f"  DATA_DIR     = {DATA_DIR}", flush=True)
        print(f"  Backup mode  = {'on' if BACKUP_MODE else 'off'}", flush=True)
        print("  Press Ctrl+C to stop.", flush=True)
        while not self._stop.is_set():
            self.httpd.handle_request()

    def stop(self):
        self._stop.set()
        if self.httpd:
            try:
                self.httpd.server_close()
            except OSError:
                pass


def main():
    port = DEFAULT_PORT
    host = "127.0.0.1"
    for arg in sys.argv[1:]:
        if arg.startswith("--port="):
            port = int(arg.split("=", 1)[1])
        elif arg.startswith("--host="):
            host = arg.split("=", 1)[1]
        elif arg in ("-h", "--help"):
            print("Usage: python backend/backup_server.py [--port=4568] [--host=127.0.0.1]")
            return 0

    server = BackupServer(port=port, host=host)

    def handle_signal(signum, frame):
        print("\nShutting down backup server...", flush=True)
        server.stop()

    signal.signal(signal.SIGINT, handle_signal)
    if hasattr(signal, "SIGTERM"):
        signal.signal(signal.SIGTERM, handle_signal)

    try:
        server.start()
    except OSError as exc:
        print(f"Could not start backup server on port {port}: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
