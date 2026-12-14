"""子进程执行与取消：超时或用户取消时终止整棵进程树。

求解脚本、xelatex、pandoc 都可能再派生子进程，只杀直接子进程会在 Windows 上
留下孤儿进程，所以统一按进程树终止。
"""

from __future__ import annotations

import os
import signal
import subprocess
import tempfile
import time
from collections.abc import Callable, Sequence
from pathlib import Path

POLL_SECONDS = 0.1
KILL_WAIT_SECONDS = 5


class Cancelled(RuntimeError):
    """调用方请求取消当前命令。"""


def kill_tree(proc: subprocess.Popen) -> None:
    if proc.poll() is not None:
        return
    if os.name == "nt":
        try:
            subprocess.run(
                ["taskkill", "/PID", str(proc.pid), "/T", "/F"],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                timeout=10,
                check=False,
            )
        except (OSError, subprocess.TimeoutExpired):
            pass
    else:
        try:
            os.killpg(os.getpgid(proc.pid), signal.SIGKILL)
        except (OSError, ProcessLookupError):
            pass
    try:
        proc.wait(timeout=KILL_WAIT_SECONDS)
    except subprocess.TimeoutExpired:
        proc.kill()
        try:
            proc.wait(timeout=KILL_WAIT_SECONDS)
        except subprocess.TimeoutExpired:
            pass


def run_command(
    cmd: Sequence[str],
    cwd: Path,
    env: dict | None = None,
    timeout: int = 180,
    should_stop: Callable[[], bool] | None = None,
) -> tuple[int, str, str]:
    """运行命令并返回 (退出码, stdout, stderr)；取消抛 Cancelled，超时抛 TimeoutError。"""
    with tempfile.TemporaryFile() as out_fh, tempfile.TemporaryFile() as err_fh:
        options: dict = {
            "cwd": str(cwd),
            "env": env,
            "stdin": subprocess.DEVNULL,
            "stdout": out_fh,
            "stderr": err_fh,
        }
        if os.name == "nt":
            options["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP
        else:
            options["start_new_session"] = True
        proc = subprocess.Popen(list(cmd), **options)
        deadline = time.monotonic() + timeout
        stopped = ""
        try:
            while proc.poll() is None:
                if should_stop is not None and should_stop():
                    stopped = "cancelled"
                    kill_tree(proc)
                    break
                if time.monotonic() >= deadline:
                    stopped = "timeout"
                    kill_tree(proc)
                    break
                time.sleep(POLL_SECONDS)
            if proc.poll() is None:
                kill_tree(proc)
            else:
                proc.wait()
        finally:
            if proc.poll() is None:
                kill_tree(proc)
        out_fh.seek(0)
        err_fh.seek(0)
        stdout = out_fh.read().decode("utf-8", "replace")
        stderr = err_fh.read().decode("utf-8", "replace")
    if stopped == "cancelled":
        raise Cancelled("已取消")
    if stopped == "timeout":
        raise TimeoutError(f"命令超时（{timeout}s）")
    return proc.returncode, stdout, stderr
