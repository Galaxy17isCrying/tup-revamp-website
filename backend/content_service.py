#!/usr/bin/env python3
"""
Chupi University - content service (backend, Python).

Loads the data/*.yml files and exposes the same payload shape as the Node
API /api/content endpoint (see backend/services/content-service.mjs). This is
the Python-side equivalent used by the backup server and by offline tooling.

Pure standard library. All functions are stateless and return fresh copies
so callers cannot mutate the internal cache.
"""

from __future__ import annotations

import copy
import os
import threading
from typing import Any, Dict, List, Optional

sys_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "scripts")
import sys as _sys  # noqa: E402
if sys_path not in _sys.path:
    _sys.path.insert(0, sys_path)
from yaml_subset import parse_file as _parse_file  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(ROOT, "data")

# Files that make up the public content payload.
CONTENT_FILES = [
    "site.yml",
    "term.yml",
    "nav.yml",
    "colleges.yml",
    "announcements.yml",
]


class ContentService:
    """In-memory content service with mtime-based reloading."""

    def __init__(self, data_dir: str = DATA_DIR):
        self.data_dir = data_dir
        self._cache: Dict[str, Any] = {}
        self._mtimes: Dict[str, float] = {}
        self._lock = threading.RLock()

    # ------------------------------------------------------------------
    # Loading
    # ------------------------------------------------------------------

    def _load(self, name: str) -> Any:
        path = os.path.join(self.data_dir, name)
        try:
            mtime = os.path.getmtime(path)
        except OSError:
            return None
        with self._lock:
            if self._mtimes.get(name) == mtime and name in self._cache:
                return self._cache[name]
            data = _parse_file(path) if os.path.isfile(path) else None
            self._cache[name] = data
            self._mtimes[name] = mtime
            return data

    def colleges(self) -> List[Dict[str, Any]]:
        return self._load("colleges.yml") or []

    def college_by_code(self, code: str) -> Optional[Dict[str, Any]]:
        for college in self.colleges():
            if college.get("code") == code:
                return college
        return None

    def announcements(self) -> List[Dict[str, Any]]:
        data = self._load("announcements.yml") or []
        return sorted(data, key=lambda a: a.get("iso", ""), reverse=True)

    def site_info(self) -> Dict[str, Any]:
        return self._load("site.yml") or {}

    def term_info(self) -> Dict[str, Any]:
        return self._load("term.yml") or {}

    def nav_items(self) -> List[Dict[str, Any]]:
        return self._load("nav.yml") or []

    def advisory(self) -> List[Dict[str, Any]]:
        return [a for a in self.announcements() if a.get("adv")]

    # ------------------------------------------------------------------
    # Payload (mirrors Node /api/content)
    # ------------------------------------------------------------------

    def payload(self) -> Dict[str, Any]:
        with self._lock:
            return {
                "site": copy.deepcopy(self.site_info()),
                "term": copy.deepcopy(self.term_info()),
                "nav": copy.deepcopy(self.nav_items()),
                "colleges": copy.deepcopy(self.colleges()),
                "announcements": copy.deepcopy(self.announcements()),
                "advisory": copy.deepcopy(self.advisory()),
                "backup": True,
                "server": "python-content-service",
            }

    def reload(self) -> None:
        """Force a reload of all content files on next access."""
        with self._lock:
            self._cache.clear()
            self._mtimes.clear()


# Module-level default instance (mirrors the module-level Node service).
default_service = ContentService()


def content_payload() -> Dict[str, Any]:
    return default_service.payload()


def colleges() -> List[Dict[str, Any]]:
    return default_service.colleges()


def college_by_code(code: str) -> Optional[Dict[str, Any]]:
    return default_service.college_by_code(code)


def announcements() -> List[Dict[str, Any]]:
    return default_service.announcements()


def advisory() -> List[Dict[str, Any]]:
    return default_service.advisory()


def site_info() -> Dict[str, Any]:
    return default_service.site_info()


def term_info() -> Dict[str, Any]:
    return default_service.term_info()


def nav_items() -> List[Dict[str, Any]]:
    return default_service.nav_items()


__all__ = [
    "ContentService", "default_service", "content_payload", "colleges",
    "college_by_code", "announcements", "advisory", "site_info", "term_info",
    "nav_items",
]
