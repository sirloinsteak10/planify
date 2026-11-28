#!/usr/bin/env python3
"""Two clients share task status through the state service, including a waiting reader."""

import importlib.util
import json
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("planify_state", ROOT / "planify-state.py")
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)


def request(port, method, path, body=None, timeout=5):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(
        f"http://127.0.0.1:{port}{path}",
        data=data,
        method=method,
        headers={"Content-Type": "application/json"} if data is not None else {},
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as res:
            return res.status, json.loads(res.read().decode())
    except urllib.error.HTTPError as err:
        return err.code, json.loads(err.read().decode())


class StateApiTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.path = Path(self.tmp.name) / "state.json"
        self.httpd = mod.make_server(self.path, "127.0.0.1", 0)
        self.port = self.httpd.server_address[1]
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.httpd.shutdown()
        self.tmp.cleanup()

    def test_empty_then_task_status_reaches_waiting_client(self):
        status, doc = request(self.port, "GET", "/api/state")
        self.assertEqual(status, 200)
        self.assertEqual(doc["rev"], 0)

        app = {"tasks": [{"id": 5061, "t": "IT Big Picture 2027", "col": "todo"}], "cols": [["todo", "To do"], ["review", "For review"]]}
        status, saved = request(self.port, "PUT", "/api/state", {"baseRev": 0, "app": app, "prefs": {"planify-tl": "projects"}})
        self.assertEqual(status, 200)
        self.assertEqual(saved["rev"], 1)

        seen = {}

        def wait_for_change():
            code, body = request(self.port, "GET", "/api/state?after=1", timeout=5)
            seen["code"] = code
            seen["body"] = body

        reader = threading.Thread(target=wait_for_change)
        reader.start()
        reader.join(0.3)
        self.assertTrue(reader.is_alive(), "reader should still be waiting before the status change")

        app["tasks"][0]["col"] = "review"
        status, saved = request(self.port, "PUT", "/api/state", {"baseRev": 1, "app": app, "prefs": {}})
        self.assertEqual(status, 200)
        self.assertEqual(saved["rev"], 2)
        reader.join(3)
        self.assertFalse(reader.is_alive())
        self.assertEqual(seen["code"], 200)
        self.assertEqual(seen["body"]["rev"], 2)
        self.assertEqual(seen["body"]["app"]["tasks"][0]["col"], "review")

        status, latest = request(self.port, "GET", "/api/state")
        self.assertEqual(latest["app"]["tasks"][0]["col"], "review")

    def test_stale_write_does_not_replace_status(self):
        app = {"tasks": [{"id": 1, "col": "todo"}]}
        request(self.port, "PUT", "/api/state", {"baseRev": 0, "app": app, "prefs": {}})
        app = {"tasks": [{"id": 1, "col": "doing"}]}
        status, saved = request(self.port, "PUT", "/api/state", {"baseRev": 1, "app": app, "prefs": {}})
        self.assertEqual(saved["rev"], 2)

        stale = {"tasks": [{"id": 1, "col": "todo"}]}
        status, conflict = request(self.port, "PUT", "/api/state", {"baseRev": 1, "app": stale, "prefs": {}})
        self.assertEqual(status, 409)
        self.assertEqual(conflict["rev"], 2)
        self.assertEqual(conflict["app"]["tasks"][0]["col"], "doing")

        status, latest = request(self.port, "GET", "/api/state")
        self.assertEqual(latest["app"]["tasks"][0]["col"], "doing")

    def test_restart_keeps_status(self):
        app = {"tasks": [{"id": 7, "col": "review"}]}
        request(self.port, "PUT", "/api/state", {"baseRev": 0, "app": app, "prefs": {"planify-mode": "dark"}})
        store = mod.Store(self.path)
        self.assertEqual(store.rev, 1)
        self.assertEqual(store.app["tasks"][0]["col"], "review")
        self.assertEqual(store.prefs["planify-mode"], "dark")

    def test_rejects_bad_body(self):
        status, _ = request(self.port, "PUT", "/api/state", {"baseRev": 0, "app": [], "prefs": {}})
        self.assertEqual(status, 400)
        status, doc = request(self.port, "GET", "/api/state")
        self.assertEqual(doc["rev"], 0)


class StaticAndWorkerTest(unittest.TestCase):
    def test_sw_is_javascript_and_api_stays_json(self):
        tmp = tempfile.TemporaryDirectory()
        root = Path(tmp.name)
        (root / "sw.js").write_text("/* planify-v7 */\n", encoding="utf-8")
        (root / "index.html").write_text("<!doctype html><title>x</title>", encoding="utf-8")
        state = root / "state.json"
        httpd = mod.make_server(state, "127.0.0.1", 0, root)
        port = httpd.server_address[1]
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        try:
            sw = urllib.request.urlopen(f"http://127.0.0.1:{port}/sw.js", timeout=5)
            self.assertEqual(sw.status, 200)
            self.assertTrue(sw.headers.get("Content-Type", "").startswith("text/javascript"))
            self.assertIn("planify-v7", sw.read().decode())
            api = urllib.request.urlopen(f"http://127.0.0.1:{port}/api/state", timeout=5)
            self.assertIn("json", api.headers.get("Content-Type", ""))
            self.assertEqual(json.loads(api.read().decode())["rev"], 0)
            worker = (ROOT.parent / "sw.js").read_text(encoding="utf-8")
            self.assertIn("const CACHE = 'planify-v7'", worker)
            self.assertIn("url.pathname.startsWith('/api/')", worker)
            self.assertNotIn("caches.match(req).then(cached =>", worker)
        finally:
            httpd.shutdown()
            tmp.cleanup()


if __name__ == "__main__":
    unittest.main()
