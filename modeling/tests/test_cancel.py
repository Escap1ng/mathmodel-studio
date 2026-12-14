"""取消链路：子进程可中断，流水线在阶段之间与求解过程中响应停止请求。"""

from __future__ import annotations

import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "modeling" / "src"))
sys.path.insert(0, str(ROOT / "gateway" / "src"))

from mms_modeling import proc  # noqa: E402
from mms_modeling.pipeline import Pipeline  # noqa: E402


class RunCommandTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def test_returns_output_on_success(self) -> None:
        code, stdout, stderr = proc.run_command(
            [sys.executable, "-c", "print('ok')"], self.root, timeout=30
        )
        self.assertEqual(code, 0)
        self.assertIn("ok", stdout)
        self.assertEqual(stderr, "")

    def test_cancel_stops_running_command(self) -> None:
        flag = {"stop": False}
        timer = threading.Timer(0.3, lambda: flag.__setitem__("stop", True))
        timer.start()
        started = time.monotonic()
        try:
            with self.assertRaises(proc.Cancelled):
                proc.run_command(
                    [sys.executable, "-c", "import time; time.sleep(30)"],
                    self.root,
                    timeout=30,
                    should_stop=lambda: flag["stop"],
                )
        finally:
            timer.cancel()
        self.assertLess(time.monotonic() - started, 10)

    def test_timeout_raises(self) -> None:
        started = time.monotonic()
        with self.assertRaises(TimeoutError):
            proc.run_command(
                [sys.executable, "-c", "import time; time.sleep(30)"],
                self.root,
                timeout=1,
            )
        self.assertLess(time.monotonic() - started, 10)


class PipelineCancelTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def make_pipeline(self, should_stop, events: list[tuple[str, dict]]) -> Pipeline:
        return Pipeline(
            job_dir=self.root / "job",
            problem="某工厂要按附件数据建立产量模型并给出工艺改进建议。",
            data_paths=[],
            provider=None,
            api_key="",
            model="offline",
            emit=lambda event, data: events.append((event, data)),
            should_stop=should_stop,
        )

    def test_cancel_between_stages(self) -> None:
        events: list[tuple[str, dict]] = []
        pipeline = self.make_pipeline(lambda: True, events)
        summary = pipeline.run()
        self.assertFalse(summary["ok"])
        self.assertEqual(summary["error"], "已取消")
        done = [data for event, data in events if event == "done"]
        self.assertEqual(len(done), 1)
        self.assertTrue(done[0].get("cancelled"))

    def test_cancel_during_solve_stops_subprocess(self) -> None:
        data = self.root / "data.csv"
        lines = ["x1,x2,y"]
        for index in range(40):
            lines.append(f"{index},{index * 2},{index * 3 + 1}")
        data.write_text("\n".join(lines) + "\n", encoding="utf-8")

        flag = {"stop": False}
        events: list[tuple[str, dict]] = []

        def emit(event: str, payload: dict) -> None:
            events.append((event, payload))
            if event == "phase" and payload.get("id") == 4 and payload.get("status") == "running":
                flag["stop"] = True

        pipeline = Pipeline(
            job_dir=self.root / "job",
            problem="某工厂要按附件数据建立产量模型并给出工艺改进建议。",
            data_paths=[data],
            provider=None,
            api_key="",
            model="offline",
            emit=emit,
            should_stop=lambda: flag["stop"],
        )
        started = time.monotonic()
        summary = pipeline.run()
        self.assertLess(time.monotonic() - started, 20)
        self.assertEqual(summary["error"], "已取消")
        done = [payload for event, payload in events if event == "done"]
        self.assertEqual(len(done), 1)
        self.assertTrue(done[0].get("cancelled"))
        self.assertFalse((self.root / "job" / "code" / "outputs" / "result.json").is_file())


if __name__ == "__main__":
    unittest.main()
