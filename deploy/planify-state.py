#!/usr/bin/env python3
"""Shared Planify state for the browser and the installed app.

Listens on localhost only. nginx proxies /api/state to it, so the site's
existing auth still covers the data. The file on disk is the one copy both
clients read and write.

GET /api/state
    Current document. rev 0 means nothing has been saved yet.

GET /api/state?after=<rev>
    If the stored rev is already newer, return it. Otherwise wait until a
    write lands or 20s passes. A timeout returns {"rev", "unchanged": true}
    so an open page can update without reloading.

PUT /api/state
    {"baseRev": <rev>, "app": {...}, "prefs": {...}}
    200 {"rev": <new>} when baseRev matches.
    409 with the current document when it does not.
"""

from __future__ import annotations

import hashlib
import json
import os
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

MAX_BODY = 4_000_000
WAIT_SEC = 20
DEFAULT_FILE = "/var/lib/planify/state.json"


def _as_int(value):
    if isinstance(value, bool) or not isinstance(value, int):
        raise ValueError("rev must be an integer")
    if value < 0:
        raise ValueError("rev must be >= 0")
    return value


class Store:
    def __init__(self, path: Path):
        self.path = path
        self.cond = threading.Condition()
        self.rev = 0
        self.app = None
        self.prefs = {}
        self.load()

    def load(self):
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            return
        except (OSError, ValueError):
            return
        if not isinstance(data, dict):
            return
        try:
            self.rev = _as_int(data.get("rev") or 0)
        except ValueError:
            self.rev = 0
        app = data.get("app")
        prefs = data.get("prefs")
        self.app = app if isinstance(app, dict) else None
        self.prefs = prefs if isinstance(prefs, dict) else {}
        if self.rev and self.app is None:
            self.rev = 0

    def _persist(self, rev, app, prefs):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        payload = json.dumps(
            {"rev": rev, "app": app, "prefs": prefs},
            separators=(",", ":"),
            ensure_ascii=False,
        ).encode("utf-8")
        tmp = self.path.with_suffix(".json.tmp")
        with tmp.open("wb") as fh:
            fh.write(payload)
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(tmp, self.path)

    def _full(self):
        return {"rev": self.rev, "app": self.app, "prefs": self.prefs}

    def read(self, after):
        with self.cond:
            if after is None or self.rev != after:
                return self._full()
            deadline = time.monotonic() + WAIT_SEC
            while self.rev == after:
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    return {"rev": self.rev, "unchanged": True}
                self.cond.wait(remaining)
            return self._full()

    def write(self, base_rev, app, prefs):
        with self.cond:
            if base_rev != self.rev:
                return 409, self._full()
            new_rev = self.rev + 1
            self._persist(new_rev, app, prefs)
            self.rev = new_rev
            self.app = app
            self.prefs = prefs
            self.cond.notify_all()
            return 200, {"rev": self.rev}


class Handler(BaseHTTPRequestHandler):
    store: Store = None  # set per process
    static_root: Path | None = None
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        return

    def _send(self, code, payload, content_type="application/json; charset=utf-8", cache_control="no-store"):
        if isinstance(payload, (dict, list)):
            body = json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
        elif isinstance(payload, bytes):
            body = payload
        else:
            body = str(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", cache_control)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def _serve_static(self, path):
        root = self.static_root
        if root is None or self.command != "GET":
            self._send(404, {"error": "not found"})
            return
        rel = "index.html" if path in ("/", "") else path.lstrip("/")
        if not rel or any(part in ("", ".", "..") for part in rel.split("/")):
            self._send(404, {"error": "not found"})
            return
        root_resolved = root.resolve()
        file = (root_resolved / rel).resolve()
        if file != root_resolved and root_resolved not in file.parents:
            self._send(404, {"error": "not found"})
            return
        if not file.is_file():
            self._send(404, {"error": "not found"})
            return
        types = {
            ".html": "text/html; charset=utf-8",
            ".js": "text/javascript",
            ".webmanifest": "application/manifest+json",
            ".png": "image/png",
            ".svg": "image/svg+xml",
            ".ico": "image/x-icon",
            ".css": "text/css; charset=utf-8",
            ".json": "application/json; charset=utf-8",
        }
        cache = "no-cache" if file.name in ("sw.js", "index.html", "manifest.webmanifest") else "public, max-age=86400"
        body = file.read_bytes()
        etag = '"' + hashlib.sha256(body).hexdigest()[:16] + '"'
        if self.headers.get("If-None-Match") == etag:
            self.send_response(304)
            self.send_header("ETag", etag)
            self.send_header("Cache-Control", cache)
            self.end_headers()
            return
        self.send_response(200)
        self.send_header("Content-Type", types.get(file.suffix.lower(), "application/octet-stream"))
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", cache)
        self.send_header("ETag", etag)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parsed = urlsplit(self.path)
        if parsed.path != "/api/state":
            self._serve_static(parsed.path)
            return
        after = None
        raw = parse_qs(parsed.query).get("after", [None])[0]
        if raw is not None:
            try:
                after = _as_int(int(raw))
            except ValueError:
                self._send(400, {"error": "bad after"})
                return
        try:
            self._send(200, self.store.read(after))
        except (BrokenPipeError, ConnectionResetError):
            return

    def do_PUT(self):
        parsed = urlsplit(self.path)
        if parsed.path != "/api/state":
            self._send(404, {"error": "not found"})
            return
        try:
            n = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            n = -1
        if n <= 0 or n > MAX_BODY:
            self._send(413 if n > MAX_BODY else 400, {"error": "bad body"})
            return
        try:
            data = json.loads(self.rfile.read(n).decode("utf-8"))
        except (UnicodeError, ValueError):
            self._send(400, {"error": "invalid json"})
            return
        if not isinstance(data, dict):
            self._send(400, {"error": "expected object"})
            return
        try:
            base = _as_int(data.get("baseRev"))
        except ValueError:
            self._send(400, {"error": "bad baseRev"})
            return
        app = data.get("app")
        prefs = data.get("prefs", {})
        if not isinstance(app, dict) or not isinstance(prefs, dict):
            self._send(400, {"error": "app and prefs must be objects"})
            return
        try:
            code, payload = self.store.write(base, app, prefs)
        except OSError:
            self._send(500, {"error": "could not save"})
            return
        self._send(code, payload)

    def do_POST(self):
        self._send(405, {"error": "use PUT"})


def make_server(state_file, host, port, static_root=None):
    store = Store(Path(state_file))
    handler = type("BoundHandler", (Handler,), {"store": store, "static_root": Path(static_root) if static_root else None})
    httpd = ThreadingHTTPServer((host, port), handler)
    httpd.daemon_threads = True
    return httpd


def main():
    host = os.environ.get("PLANIFY_STATE_BIND", "127.0.0.1")
    port = int(os.environ.get("PLANIFY_STATE_PORT", "8787"))
    path = os.environ.get("PLANIFY_STATE_FILE", DEFAULT_FILE)
    static_root = os.environ.get("PLANIFY_STATIC") or None
    httpd = make_server(path, host, port, static_root)
    bound = httpd.server_address[1]
    print(f"planify-state listening on http://{host}:{bound}", flush=True)
    httpd.serve_forever()


if __name__ == "__main__":
    main()
