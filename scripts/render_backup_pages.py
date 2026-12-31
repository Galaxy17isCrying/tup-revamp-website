#!/usr/bin/env python3
"""
Pre-render static HTML fallback pages from data/*.yml for the Python backup
system.

If the React/Vite frontend (or its JavaScript bundle) fails to load, the
Node API can serve these pre-rendered pages from dist/backup/ instead of a
blank #root. This keeps the public university site reachable without any
client-side JavaScript.

Usage
-----
    python scripts/render_backup_pages.py        # writes dist/backup/*.html
    python scripts/render_backup_pages.py --clean

Stdlib only.
"""

import os
import sys
import shutil
import html as html_mod


def esc(value):
    if value is None:
        return ""
    return html_mod.escape(str(value), quote=True)

# Shared stdlib YAML subset parser (same one used by the backup server).
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from yaml_subset import parse_file as _parse_file  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(ROOT, "data")
DIST_DIR = os.path.join(ROOT, "dist")
BACKUP_DIR = os.path.join(DIST_DIR, "backup")


def load_yaml(name):
    """Load a data file by name (e.g. 'colleges.yml')."""
    path = os.path.join(DATA_DIR, name)
    if not os.path.isfile(path):
        return None
    return _parse_file(path)


# ---------------------------------------------------------------------------
# Page rendering
# ---------------------------------------------------------------------------

BASE_CSS = """
* { box-sizing: border-box; }
body { margin: 0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
       color: #1a1a1a; background: #f7f5f0; line-height: 1.5; }
.site-header { background: #7b1126; color: #fff; padding: 14px 0; }
.header-inner { max-width: 1000px; margin: 0 auto; padding: 0 20px;
                display: flex; align-items: center; gap: 22px; flex-wrap: wrap; }
.brand { font-weight: 800; font-size: 1.25rem; text-decoration: none; color: #f4c542; }
.nav a { text-decoration: none; color: #e8dccb; margin-left: 18px; font-size: 0.95rem; }
.nav a.active, .nav a:hover { color: #fff; text-decoration: underline; }
.fallback-banner { background: #b3261e; color: #fff; padding: 8px 20px; font-size: 0.9rem;
                   display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
.fallback-banner a { color: #f4c542; text-decoration: underline; }
.page-body { max-width: 1000px; margin: 24px auto; padding: 0 20px; }
h1 { font-size: 1.75rem; margin: 0 0 10px; color: #7b1126; }
h2 { font-size: 1.3rem; margin: 24px 0 10px; color: #7b1126; }
h3 { font-size: 1.1rem; margin: 18px 0 8px; color: #7b1126; }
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
.muted { color: #5a554b; font-size: 0.9rem; }
"""


def page(title, body, active="/"):
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>{esc(title)} | Chupi University - Manila</title>
<meta name="description" content="Fallback page served by the Python backup system." />
<link rel="icon" type="image/png" href="/images/crest-3d.png" />
<style>{BASE_CSS}</style>
</head>
<body>
<header class="site-header">
  <div class="header-inner">
    <a class="brand" href="/">Chupi University - Manila</a>
    <nav class="nav">
      <a href="/" class="{'active' if active == '/' else ''}">Home</a>
      <a href="/colleges" class="{'active' if active == '/colleges' else ''}">Colleges</a>
      <a href="/admissions" class="{'active' if active == '/admissions' else ''}">Admission</a>
      <a href="/about" class="{'active' if active == '/about' else ''}">About</a>
    </nav>
    <span style="font-size:.75rem;letter-spacing:.06em;text-transform:uppercase;
      padding:2px 8px;border-radius:10px;background:rgba(255,255,255,0.12);color:#fff;">
      BACKUP
    </span>
  </div>
  <div class="fallback-banner">
    <strong>Fallback mode.</strong> The JavaScript frontend could not be loaded;
    you are viewing a server-rendered backup page.
    <a href="/backup/">Backup index</a>
  </div>
</header>
<main class="page-body">{body}</main>
<footer class="site-footer" style="margin-top:30px;padding:20px;color:#5a554b;font-size:.9rem;border-top:1px solid #d9d2c4;">
  Chupi University - Manila &bull; served by the Python backup system &bull;
  <a href="/backup/">Backup index</a>
</footer>
</body>
</html>"""


def render_home(colleges, term):
    adv = [a for a in load_yaml("announcements.yml") or [] if a.get("adv")][:5]
    rows = ""
    for a in adv:
        rows += (f"<tr><td>{esc(a.get('date',''))}</td>"
                 f"<td><span class='badge'>{esc(a.get('tag',''))}</span></td>"
                 f"<td>{esc(a.get('title',''))}</td></tr>")
    cards = ""
    for c in colleges:
        color = c.get("color") or "#7b1126"
        cards += f"""
  <div class="card" style="border-top:4px solid {esc(color)};">
    <div class="tag">{esc(c.get('code',''))}</div>
    <h3>{esc(c.get('name',''))}</h3>
    <p class="muted">{esc(c.get('tagline',''))}</p>
    <p>{len(c.get('programs') or [])} programs &bull; Dean: {esc(c.get('dean',''))}</p>
    <a href="/backup/college/{esc(c.get('code',''))}.html">View college &rarr;</a>
  </div>
"""
    return page("Home", f"""
<p class="muted">Academic year: {esc(term.get('sy',''))}, term {esc(term.get('term',''))}.</p>
<h2>Advisories</h2>
<table><thead><tr><th>Date</th><th>Tag</th><th>Notice</th></tr></thead>
<tbody>{rows or '<tr><td colspan="3">No active advisories.</td></tr>'}</tbody></table>
<h2>Colleges</h2>
<div class="grid">{cards}</div>
""", active="/")


def render_colleges(colleges):
    items = ""
    for c in colleges:
        color = c.get("color") or "#7b1126"
        officials = "".join(
            f"<li><strong>{esc(o.get('role',''))}</strong>: {esc(o.get('name',''))}"
            + (f" ({esc(o.get('dept',''))})" if o.get('dept') else "") + "</li>"
            for o in (c.get('officials') or [])) or "<li>none listed</li>"
        items += f"""
  <div class="card" style="border-top:4px solid {esc(color)};">
    <div class="tag">{esc(c.get('code',''))}</div>
    <h2>{esc(c.get('name',''))}</h2>
    <p>{esc(c.get('tagline',''))}</p>
    <p class="muted">Dean: {esc(c.get('dean',''))}</p>
    <h3>Programs</h3>
    <ul>{''.join(f'<li>{esc(p)}</li>' for p in (c.get('programs') or []))}</ul>
    <h3>Officials</h3><ul>{officials}</ul>
    <h3>Mission</h3><p>{esc(c.get('mission',''))}</p>
    <h3>Vision</h3><p>{esc(c.get('vision',''))}</p>
    <a href="/backup/college/{esc(c.get('code',''))}.html">View college &rarr;</a>
  </div>
"""
    return page("Colleges", f"""
<h2>Colleges</h2>
<p>Six colleges, server-rendered by the Python backup system.</p>
<div class="grid">{items}</div>
""", active="/colleges")


def render_college(code, college):
    color = college.get("color") or "#7b1126"
    history = "".join(
        f"<tr><td>{esc(h.get('year',''))}</td><td><strong>{esc(h.get('title',''))}</strong></td>"
        f"<td>{esc(h.get('text',''))}</td></tr>"
        for h in (college.get('history') or []))
    values = "".join(f"<span class='badge'>{esc(v)}</span>" for v in (college.get('values') or []))
    return page(college.get("name", code), f"""
<h2 style="border-left:5px solid {esc(color)};padding-left:10px;">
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
<h3>Goals</h3>
<ul>{''.join(f'<li>{esc(g)}</li>' for g in (college.get('goals') or [])) or '<li>none listed</li>'}</ul>
<h3>Values</h3><p>{values or '<span class="muted">none listed</span>'}</p>
<h3>Officials</h3>
<ul>{''.join(f"<li><strong>{esc(o.get('role',''))}</strong>: {esc(o.get('name',''))}"
             + (f" ({esc(o.get('dept',''))})" if o.get('dept') else "") + "</li>"
             for o in (college.get('officials') or [])) or '<li>none listed</li>'}</ul>
<h3>Mission</h3><p>{esc(college.get('mission',''))}</p>
<h3>Vision</h3><p>{esc(college.get('vision',''))}</p>
<p class="muted"><a href="/backup/colleges.html">&larr; Back to colleges</a></p>
""", active=f"/backup/college/{code}.html")


def render_admissions():
    return page("Admission", """
<h2>Admission</h2>
<p>Server-rendered by the Python backup system. Full applicant forms live on
the main React frontend; this fallback page lists the admission path.</p>
<h3>How to apply</h3>
<ol>
  <li>Choose a program and campus.</li>
  <li>Prepare requirements (photo, birth certificate, report card, good moral).</li>
  <li>Submit the application and pay the fee.</li>
  <li>Take the entrance exam when scheduled.</li>
  <li>Wait for qualification and enrollment.</li>
</ol>
<h3>Application types</h3>
<ul><li>Freshman</li><li>Transfer</li><li>Graduate</li></ul>
<p class="muted"><a href="/backup/index.html">Back to home</a></p>
""", active="/admissions")


def render_about(term, colleges):
    return page("About", f"""
<h2>About</h2>
<p>Recognized excellence in engineering and technology education.</p>
<p>This page is served by the <span class="code">Python backup system</span>.
It renders the same data/*.yml files the Node API uses, so the public site
stays online even when the React frontend or its JavaScript bundle fails to
load.</span></p>
<h3>Academic term</h3>
<table>
  <tr><th>School year</th><td>{esc(term.get('sy',''))}</td></tr>
  <tr><th>Term</th><td>{esc(term.get('term',''))}</td></tr>
</table>
<h3>Colleges</h3>
<ul>{''.join(f'<li><strong>{esc(c.get("name",""))}</strong> ({esc(c.get("code",""))})</li>' for c in colleges)}</ul>
<p class="muted"><a href="/backup/index.html">Back to home</a></p>
""", active="/about")


def render_index(colleges):
    links = "".join(
        f'<li><a href="/backup/college/{esc(c.get("code",""))}.html">{esc(c.get("name",""))}</a></li>'
        for c in colleges)
    return page("Backup index", f"""
<h2>Backup pages</h2>
<p>The following pages were pre-rendered by <code>scripts/render_backup_pages.py</code>
and are served when the JavaScript frontend cannot load.</p>
<ul>
  <li><a href="/backup/index.html">Home</a></li>
  <li><a href="/backup/colleges.html">Colleges</a></li>
  <li><a href="/backup/admissions.html">Admission</a></li>
  <li><a href="/backup/about.html">About</a></li>
  <li>Colleges:{links if links else ' none'}</li>
</ul>
<p class="muted"><a href="/">Return to main site</a></p>
""", active="/backup/")


def write(name, content):
    path = os.path.join(BACKUP_DIR, name)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as handle:
        handle.write(content)
    return path


def main():
    clean = "--clean" in sys.argv
    if clean and os.path.isdir(BACKUP_DIR):
        shutil.rmtree(BACKUP_DIR)
    os.makedirs(BACKUP_DIR, exist_ok=True)

    colleges = load_yaml("colleges.yml") or []
    term = load_yaml("term.yml") or {}
    site = load_yaml("site.yml") or {}

    written = []
    written.append(write("index.html", render_home(colleges, term)))
    written.append(write("colleges.html", render_colleges(colleges)))
    written.append(write("admissions.html", render_admissions()))
    written.append(write("about.html", render_about(term, colleges)))
    written.append(write("index.html", render_index(colleges)))  # /backup/ dir index
    for c in colleges:
        code = c.get("code")
        written.append(write(f"college/{code}.html", render_college(code, c)))

    print(f"Rendered {len(written)} backup pages into {BACKUP_DIR}")
    for path in written:
        print("  ", os.path.relpath(path, ROOT))
    return 0


if __name__ == "__main__":
    sys.exit(main())
