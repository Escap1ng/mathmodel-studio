"""本机通道契约测试：鉴权边界、事件 SSE 回放与取消。"""

from __future__ import annotations

import http.client
import json
import os
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "gateway" / "src"))

from mms_gateway.server import ChannelServer, Handler  # noqa: E402

TOKEN = "test-token"
PROBLEM = "某工厂要按附件数据建立产量模型并给出工艺改进建议。"


class QuickRunner:
    def __init__(self, emit, should_stop) -> None:
        self.emit = emit
        self.should_stop = should_stop

    def run(self) -> None:
        self.emit("log", {"level": "info", "text": "started"})
        self.emit("done", {"ok": True, "outputs": {}})


class WaitRunner:
    def __init__(self, emit, should_stop) -> None:
        self.emit = emit
        self.should_stop = should_stop

    def run(self) -> None:
        self.emit("log", {"level": "info", "text": "started"})
        while not self.should_stop():
            time.sleep(0.01)
        self.emit("done", {"ok": False, "cancelled": True, "outputs": {}})


class ServerContractTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        env = mock.patch.dict(os.environ, {"MMS_DATA_DIR": str(self.root / "data")})
        env.start()
        self.addCleanup(env.stop)
        self.mode = "quick"

        def factory(**kwargs):
            runner = QuickRunner if self.mode == "quick" else WaitRunner
            return runner(kwargs["emit"], kwargs["should_stop"])

        self.server = ChannelServer(("127.0.0.1", 0), Handler, TOKEN, self.root, runner_factory=factory)
        self.port = self.server.server_address[1]
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self) -> None:
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=5)
        self._tmp.cleanup()

    def request(
        self,
        method: str,
        path: str,
        body: dict | None = None,
        headers: dict | None = None,
        token: bool = True,
    ) -> tuple[int, bytes]:
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        hdrs = dict(headers or {})
        if token:
            hdrs.setdefault("Authorization", f"Bearer {TOKEN}")
        data = None
        if body is not None:
            data = json.dumps(body, ensure_ascii=False).encode("utf-8")
            hdrs.setdefault("Content-Type", "application/json")
        conn.request(method, path, body=data, headers=hdrs)
        resp = conn.getresponse()
        raw = resp.read()
        conn.close()
        return resp.status, raw

    def start_run(self, problem: str = PROBLEM) -> str:
        status, raw = self.request("POST", "/runs", {"problem": problem, "provider": {"id": "fake"}})
        payload = json.loads(raw)
        self.assertEqual(status, 200, payload)
        self.assertTrue(payload.get("ok"))
        return payload["runId"]

    def read_events(self, run_id: str, query: str = "") -> list[dict]:
        status, raw = self.request("GET", f"/runs/{run_id}/events{query}")
        self.assertEqual(status, 200)
        frames: list[dict] = []
        for block in raw.decode("utf-8").split("\n\n"):
            frame: dict = {}
            for line in block.splitlines():
                if line.startswith("id:"):
                    frame["id"] = line[3:].strip()
                elif line.startswith("event:"):
                    frame["event"] = line[6:].strip()
                elif line.startswith("data:"):
                    frame["data"] = json.loads(line[5:].strip())
            if frame.get("event"):
                frames.append(frame)
        return frames

    def test_health_and_providers(self) -> None:
        status, raw = self.request("GET", "/health")
        self.assertEqual(status, 200)
        self.assertTrue(json.loads(raw)["ok"])
        status, raw = self.request("GET", "/providers")
        self.assertEqual(status, 200)
        ids = [item["id"] for item in json.loads(raw)["providers"]]
        self.assertIn("fake", ids)

    def test_guard_checks_token_host_and_origin(self) -> None:
        status, _ = self.request("GET", "/health", token=False)
        self.assertEqual(status, 401)
        status, _ = self.request("GET", "/health", headers={"Authorization": "Bearer wrong"})
        self.assertEqual(status, 401)
        status, _ = self.request("GET", "/health", headers={"Host": "evil.example"})
        self.assertEqual(status, 403)
        status, _ = self.request("GET", "/health", headers={"Origin": "http://evil.example"})
        self.assertEqual(status, 403)
        status, _ = self.request(
            "GET", "/health", headers={"Origin": f"http://127.0.0.1:{self.port}"}
        )
        self.assertEqual(status, 200)

    def test_run_stream_and_replay_after_last_id(self) -> None:
        run_id = self.start_run()
        events = self.read_events(run_id)
        self.assertEqual([item["event"] for item in events], ["log", "done"])
        self.assertEqual([item["id"] for item in events], ["1", "2"])
        self.assertTrue(events[-1]["data"]["ok"])
        tail = self.read_events(run_id, "?last_id=1")
        self.assertEqual([item["event"] for item in tail], ["done"])

    def test_cancel_marks_job_stopped(self) -> None:
        self.mode = "wait"
        run_id = self.start_run()
        status, raw = self.request("POST", f"/runs/{run_id}/cancel")
        self.assertEqual(status, 200)
        self.assertTrue(json.loads(raw)["ok"])
        events = self.read_events(run_id)
        self.assertEqual(events[-1]["event"], "done")
        self.assertTrue(events[-1]["data"].get("cancelled"))

    def test_rejects_bad_requests(self) -> None:
        status, _ = self.request("POST", "/runs", {"problem": "短", "provider": {"id": "fake"}})
        self.assertEqual(status, 400)
        status, _ = self.request(
            "POST", "/runs", {"problem": PROBLEM, "provider": {"id": "unknown"}}
        )
        self.assertEqual(status, 400)
        status, _ = self.request(
            "POST",
            "/runs",
            {"problem": PROBLEM, "dataPaths": [str(self.root / "missing.csv")], "provider": {"id": "fake"}},
        )
        self.assertEqual(status, 400)
        status, _ = self.request("GET", "/runs/missing/events")
        self.assertEqual(status, 404)
        status, _ = self.request("POST", "/runs/missing/cancel")
        self.assertEqual(status, 404)
        status, _ = self.request("GET", "/nope")
        self.assertEqual(status, 404)


if __name__ == "__main__":
    unittest.main()
