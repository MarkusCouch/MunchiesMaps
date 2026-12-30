#!/usr/bin/env python3
"""Retry failed matrix fetch tasks from JSONL failure artifacts."""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
# Failures that a retry cannot fix: the same query gives the same empty answer, and the existing
# file was kept on purpose (fetch_overpass.py --allow-empty-overwrite replaces it deliberately).
NON_RETRYABLE_ERROR_TYPES = {"empty_result_guard"}
# A task needs room for at least one worst-case Overpass request (see fetch_overpass.py).
MIN_SECONDS_FOR_TASK = 240


def load_tasks(failures_dir: Path, skipped: list[dict[str, str]] | None = None) -> list[dict[str, str]]:
    tasks: dict[tuple[str, str, str], dict[str, str]] = {}
    for file in sorted(failures_dir.rglob("*.jsonl")):
        try:
            for line in file.read_text(encoding="utf-8").splitlines():
                if not line.strip():
                    continue
                try:
                    item = json.loads(line)
                except json.JSONDecodeError:
                    continue
                country = str(item.get("country", "")).strip().lower()
                region_key = str(item.get("region_key", "")).strip().lower()
                category = str(item.get("category", "")).strip().lower()
                if not (country and region_key and category):
                    continue
                if str(item.get("error_type", "")).strip() in NON_RETRYABLE_ERROR_TYPES:
                    if skipped is not None:
                        skipped.append({"country": country, "region_key": region_key, "category": category})
                    continue
                tasks[(country, region_key, category)] = {
                    "country": country,
                    "region_key": region_key,
                    "category": category,
                }
        except OSError:
            continue
    return list(tasks.values())


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--failures-dir", required=True)
    p.add_argument("--max-workers", type=int, default=1)
    p.add_argument("--pause-seconds", type=float, default=7.0)
    p.add_argument(
        "--endpoint-state",
        default=str(ROOT / "artifacts" / "endpoint-state.json"),
        help="Endpoint health file shared by all retries (see fetch_overpass.py --endpoint-state)",
    )
    p.add_argument(
        "--time-budget-minutes",
        type=float,
        help="Finish within this many minutes; tasks left over are reported as not started",
    )
    args = p.parse_args()
    deadline = time.monotonic() + args.time_budget_minutes * 60 if args.time_budget_minutes else None

    if args.max_workers != 1:
        print("[warn] max_workers>1 currently not implemented; running sequentially.")

    failures_dir = Path(args.failures_dir)
    skipped: list[dict[str, str]] = []
    tasks = load_tasks(failures_dir, skipped)
    for item in skipped:
        print(
            f"[retry] not retried (empty result, existing file kept): "
            f"{item['country']}/{item['region_key']}:{item['category']}"
        )
    if not tasks:
        print("No failed fetch tasks to retry")
        return 0

    after_retry = ROOT / "artifacts" / "fetch-failures-after-retry.jsonl"
    after_retry.parent.mkdir(parents=True, exist_ok=True)
    after_retry.write_text("", encoding="utf-8")

    for idx, task in enumerate(tasks, start=1):
        remaining = None if deadline is None else deadline - time.monotonic()
        if remaining is not None and remaining < MIN_SECONDS_FOR_TASK:
            rest = tasks[idx - 1:]
            print(f"[retry] time budget nearly used up; {len(rest)} of {len(tasks)} tasks not started")
            with after_retry.open("a", encoding="utf-8") as handle:
                for item in rest:
                    handle.write(json.dumps({**item, "error_type": "not_started_time_budget",
                                             "error_message": "time budget of the retry job used up"}) + "\n")
            break
        print(f"[retry] ({idx}/{len(tasks)}) {task['country']}/{task['region_key']}:{task['category']}")
        cmd = [
            sys.executable,
            "fetch_data/fetch_overpass.py",
            "--countries",
            task["country"],
            "--regions",
            task["region_key"],
            "--layers",
            task["category"],
            "--failure-log-jsonl",
            str(after_retry),
            "--endpoint-state",
            args.endpoint_state,
            # The shared endpoint state replaces a smoke test of every endpoint before each task.
            "--skip-smoke-test",
        ]
        if remaining is not None:
            cmd += ["--time-budget-minutes", f"{remaining / 60:.2f}"]
        proc = subprocess.run(cmd, cwd=ROOT)
        if proc.returncode == 0:
            print("[retry] success")
        else:
            print("[retry] failed")
        time.sleep(max(0.0, args.pause_seconds))

    remaining = []
    for line in after_retry.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        try:
            error_type = str(json.loads(line).get("error_type", ""))
        except json.JSONDecodeError:
            error_type = ""
        if error_type in NON_RETRYABLE_ERROR_TYPES:
            print(f"[retry] empty result, existing file kept: {line.strip()[:200]}")
            continue
        remaining.append(line)
    if remaining:
        print(f"[retry] remaining failures: {len(remaining)}")
        return 1
    print("[retry] all retry tasks successful")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
