"""Unit tests for the Overpass fetch pipeline (stdlib unittest, no network).

Run: python -m unittest discover -s fetch_data/tests -v
"""
from __future__ import annotations

import io
import json
import os
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[2]
for extra in (ROOT, ROOT / "fetch_data", ROOT / "scripts"):
    if str(extra) not in sys.path:
        sys.path.insert(0, str(extra))

import requests  # noqa: E402

import fetch_overpass  # noqa: E402
import fetch_stale_overpass  # noqa: E402
import check_stale_json  # noqa: E402
import compare_geojson_counts  # noqa: E402
import retry_failed_fetches  # noqa: E402

A, B, C = "https://a.example/api", "https://b.example/api", "https://c.example/api"


def quiet(func, *args, **kwargs):
    """Call func with stdout swallowed (the pipeline logs a lot)."""
    with redirect_stdout(io.StringIO()):
        return func(*args, **kwargs)


def feature_collection(count: int) -> str:
    features = [
        {"type": "Feature", "geometry": {"type": "Point", "coordinates": [10.0 + i / 1000, 50.0]}, "properties": {"id": i}}
        for i in range(count)
    ]
    return json.dumps({"type": "FeatureCollection", "features": features})


class FakeResponse:
    def __init__(self, status_code=200, payload=None, headers=None, text=None):
        self.status_code = status_code
        self._payload = payload
        self.headers = headers or {"Content-Type": "application/json"}
        self.text = text if text is not None else (json.dumps(payload) if payload is not None else "")
        self.content = self.text.encode("utf-8")

    def json(self):
        return json.loads(self.text)

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.HTTPError(f"HTTP {self.status_code}")


class ScriptedPost:
    """Fake requests.post: per endpoint a list of outcomes (FakeResponse or exception), last one repeats."""

    def __init__(self, script):
        self.script = {endpoint: list(outcomes) for endpoint, outcomes in script.items()}
        self.calls = []

    def __call__(self, endpoint, data=None, headers=None, timeout=None):
        self.calls.append((endpoint, timeout))
        outcomes = self.script[endpoint]
        outcome = outcomes.pop(0) if len(outcomes) > 1 else outcomes[0]
        if isinstance(outcome, Exception):
            raise outcome
        return outcome

    def count(self, endpoint):
        return sum(1 for called, _ in self.calls if called == endpoint)


OK = FakeResponse(payload={"elements": [{"type": "node", "id": 1, "lat": 50.0, "lon": 10.0}]})


class EndpointPoolTest(unittest.TestCase):
    def test_demoted_after_two_consecutive_failures(self):
        pool = fetch_overpass.EndpointPool([A, B, C])
        quiet(pool.record_failure, A, "timeout")
        self.assertEqual(pool.ordered(), [A, B, C])
        self.assertTrue(quiet(pool.record_failure, A, "timeout"))
        self.assertEqual(pool.ordered(), [B, C])

    def test_success_resets_the_counter(self):
        pool = fetch_overpass.EndpointPool([A, B])
        quiet(pool.record_failure, A, "timeout")
        pool.record_success(A)
        quiet(pool.record_failure, A, "timeout")
        self.assertEqual(pool.ordered(), [A, B])

    def test_all_demoted_gives_a_fresh_start(self):
        pool = fetch_overpass.EndpointPool([A, B], max_consecutive_failures=1)
        quiet(pool.record_failure, A, "x")
        quiet(pool.record_failure, B, "x")
        self.assertEqual(quiet(pool.ordered), [A, B])
        self.assertEqual(pool.demoted, [])

    def test_state_is_shared_through_the_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            state = Path(tmp) / "state.json"
            first = fetch_overpass.EndpointPool([A, B], state_path=state)
            quiet(first.record_failure, A, "timeout")
            quiet(first.record_failure, A, "timeout")
            second = fetch_overpass.EndpointPool([A, B], state_path=state)
            self.assertEqual(second.ordered(), [B])

    def test_cooling_endpoint_is_tried_last(self):
        pool = fetch_overpass.EndpointPool([A, B])
        pool.set_cooldown(A, 120)
        self.assertEqual(pool.ordered(), [B, A])
        self.assertGreater(pool.wait_seconds(A), 100)
        self.assertEqual(pool.wait_seconds(B), 0)


@mock.patch.object(fetch_overpass.time, "sleep", lambda *_: None)
class RequestWithRetryTest(unittest.TestCase):
    def run_request(self, pool, timeout=180):
        return quiet(fetch_overpass.request_with_retry, pool, "[out:json];", timeout)

    def test_dead_first_endpoint_is_skipped_after_two_failures(self):
        post = ScriptedPost({A: [requests.ReadTimeout("slow")], B: [OK]})
        pool = fetch_overpass.EndpointPool([A, B])
        with mock.patch.object(fetch_overpass.requests, "post", post):
            for _ in range(5):
                self.run_request(pool)
        self.assertEqual(post.count(A), 2)
        self.assertEqual(post.count(B), 5)

    def test_read_timeout_follows_the_query_timeout(self):
        post = ScriptedPost({A: [OK]})
        with mock.patch.object(fetch_overpass.requests, "post", post):
            self.run_request(fetch_overpass.EndpointPool([A]), timeout=180)
        self.assertEqual(post.calls[0][1], (fetch_overpass.REQUEST_CONNECT_TIMEOUT, 210))

    def test_429_sets_a_cooldown_from_retry_after_and_fails_over(self):
        too_many = FakeResponse(status_code=429, headers={"Retry-After": "120"}, text="busy")
        post = ScriptedPost({A: [too_many], B: [OK]})
        pool = fetch_overpass.EndpointPool([A, B])
        with mock.patch.object(fetch_overpass.requests, "post", post):
            result = self.run_request(pool)
        self.assertEqual(result["elements"][0]["id"], 1)
        self.assertGreater(pool.wait_seconds(A), 100)
        self.assertEqual(pool.ordered(), [B, A])

    def test_429_does_not_demote(self):
        too_many = FakeResponse(status_code=429, headers={"Retry-After": "1"}, text="busy")
        post = ScriptedPost({A: [too_many], B: [OK]})
        pool = fetch_overpass.EndpointPool([A, B])
        with mock.patch.object(fetch_overpass.requests, "post", post):
            for _ in range(3):
                self.run_request(pool)
        self.assertEqual(pool.demoted, [])

    def test_no_request_starts_without_room_before_the_deadline(self):
        post = ScriptedPost({A: [OK]})
        deadline = fetch_overpass.time.monotonic() + 100  # less than one worst-case request (232 s)
        with mock.patch.object(fetch_overpass.requests, "post", post):
            with self.assertRaises(fetch_overpass.FetchRequestError) as ctx:
                quiet(fetch_overpass.request_with_retry, fetch_overpass.EndpointPool([A]), "[out:json];", 180, deadline=deadline)
        self.assertEqual(ctx.exception.status, "time_budget")
        self.assertEqual(post.calls, [])

    def test_request_starts_with_enough_room(self):
        post = ScriptedPost({A: [OK]})
        deadline = fetch_overpass.time.monotonic() + 600
        with mock.patch.object(fetch_overpass.requests, "post", post):
            quiet(fetch_overpass.request_with_retry, fetch_overpass.EndpointPool([A]), "[out:json];", 180, deadline=deadline)
        self.assertEqual(len(post.calls), 1)

    def test_waits_for_retry_after_before_reusing_a_cooling_endpoint(self):
        sleeps = []
        post = ScriptedPost({A: [OK]})
        pool = fetch_overpass.EndpointPool([A])
        pool.set_cooldown(A, 30)
        with mock.patch.object(fetch_overpass.requests, "post", post), mock.patch.object(
            fetch_overpass.time, "sleep", sleeps.append
        ):
            self.run_request(pool)
        self.assertTrue(any(25 < seconds <= 30 for seconds in sleeps), sleeps)

    def test_runtime_error_remark_is_a_failure(self):
        remark = "runtime error: Query timed out in \"query\" at line 3 after 181 seconds."
        partial = FakeResponse(payload={"elements": [], "remark": remark})
        post = ScriptedPost({A: [partial], B: [partial], C: [OK]})
        pool = fetch_overpass.EndpointPool([A, B, C])
        with mock.patch.object(fetch_overpass.requests, "post", post):
            with self.assertRaises(fetch_overpass.FetchRequestError) as ctx:
                self.run_request(pool)
        self.assertEqual(ctx.exception.status, "runtime_error")
        # Tried on RUNTIME_ERROR_MAX_ENDPOINTS endpoints only, and nobody is demoted for it.
        self.assertEqual(post.count(C), 0)
        self.assertEqual(pool.demoted, [])

    def test_harmless_remark_is_accepted(self):
        response = FakeResponse(payload={"elements": [], "remark": "runtime remark: Timeout is 180"})
        post = ScriptedPost({A: [response]})
        with mock.patch.object(fetch_overpass.requests, "post", post):
            result = self.run_request(fetch_overpass.EndpointPool([A]))
        self.assertEqual(result["elements"], [])

    def test_bad_request_does_not_demote(self):
        post = ScriptedPost({A: [FakeResponse(status_code=400, text="syntax")]})
        pool = fetch_overpass.EndpointPool([A])
        with mock.patch.object(fetch_overpass.requests, "post", post):
            for _ in range(3):
                with self.assertRaises(fetch_overpass.FetchRequestError):
                    self.run_request(pool)
        self.assertEqual(pool.demoted, [])


class HelperTest(unittest.TestCase):
    def test_parse_retry_after(self):
        self.assertEqual(fetch_overpass.parse_retry_after("45"), 45.0)
        self.assertIsNone(fetch_overpass.parse_retry_after(""))
        self.assertIsNone(fetch_overpass.parse_retry_after("soon"))
        now = datetime(2026, 12, 30, 12, 0, tzinfo=timezone.utc).timestamp()
        self.assertEqual(fetch_overpass.parse_retry_after("Wed, 30 Dec 2026 12:01:30 GMT", now=now), 90.0)

    def test_runtime_error_detection(self):
        detect = fetch_overpass.overpass_runtime_error
        self.assertTrue(detect({"remark": "runtime error: Query run out of memory using about 2048 MB of RAM."}))
        self.assertTrue(detect({"remark": "runtime error: Query timed out in \"recurse\" at line 5"}))
        self.assertIsNone(detect({"remark": "runtime remark: Timeout is 180 and maxsize is 536870912."}))
        self.assertIsNone(detect({"elements": []}))
        self.assertIsNone(detect(None))

    def test_empty_result_guard(self):
        guard = fetch_overpass.empty_result_guard
        with tempfile.TemporaryDirectory() as tmp:
            populated = Path(tmp) / "populated.geojson"
            populated.write_text(feature_collection(12), encoding="utf-8")
            empty = Path(tmp) / "empty.geojson"
            empty.write_text(feature_collection(0), encoding="utf-8")
            broken = Path(tmp) / "broken.geojson"
            broken.write_text("{", encoding="utf-8")
            self.assertEqual(guard(populated, 0), 12)
            self.assertIsNone(guard(populated, 0, allow_empty_overwrite=True))
            self.assertIsNone(guard(populated, 3))
            self.assertIsNone(guard(empty, 0))
            self.assertIsNone(guard(broken, 0))
            self.assertIsNone(guard(Path(tmp) / "missing.geojson", 0))


@mock.patch.object(fetch_overpass.time, "sleep", lambda *_: None)
class RunGuardTest(unittest.TestCase):
    """run() keeps a populated file when Overpass answers with nothing."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.target = root / "resources" / "geojson" / "testland" / "tl-a" / "fuel.geojson"
        self.target.parent.mkdir(parents=True)
        self.target.write_text(feature_collection(7), encoding="utf-8")
        config = {
            "overpass": {"endpoints": [A], "timeout": 60, "request_delay_seconds": 0},
            "countries": {
                "testland": {"label": "Testland", "iso3166_1": "TL", "regions": [{"id": "tl-a", "label": "A", "match_value": "A"}]}
            },
            "categories": {"fuel": "fuel"},
        }
        self.patches = [
            mock.patch.object(fetch_overpass, "ROOT_DIR", root),
            mock.patch.object(fetch_overpass, "RESOURCE_DIR", root / "resources" / "geojson"),
            mock.patch.object(fetch_overpass, "ARTIFACTS_DIR", root / "artifacts"),
            mock.patch.object(fetch_overpass, "load_config", lambda: config),
        ]
        for patch in self.patches:
            patch.start()

    def tearDown(self):
        for patch in self.patches:
            patch.stop()
        self.tmp.cleanup()

    def fetch(self, elements, **kwargs):
        with mock.patch.object(fetch_overpass, "request_with_retry", lambda *a, **k: {"elements": elements}):
            return quiet(fetch_overpass.run, skip_smoke_test=True, skip_manifest=True, **kwargs)

    def test_empty_result_keeps_the_file(self):
        before = self.target.read_text(encoding="utf-8")
        self.assertEqual(self.fetch([]), fetch_overpass.EXIT_EMPTY_RESULT_KEPT)
        self.assertEqual(self.target.read_text(encoding="utf-8"), before)

    def test_flag_allows_the_empty_overwrite(self):
        self.assertEqual(self.fetch([], allow_empty_overwrite=True), 0)
        self.assertEqual(fetch_overpass.count_features(self.target), 0)

    def test_non_empty_result_is_written(self):
        self.assertEqual(self.fetch([{"type": "node", "id": 5, "lat": 50.0, "lon": 10.0}]), 0)
        self.assertEqual(fetch_overpass.count_features(self.target), 1)

    def test_time_budget_starts_no_new_task(self):
        with mock.patch.object(fetch_overpass.time, "monotonic", side_effect=[0.0] + [10_000.0] * 10):
            result = self.fetch([{"type": "node", "id": 5, "lat": 50.0, "lon": 10.0}], time_budget_minutes=60)
        self.assertEqual(result, 0)
        self.assertEqual(fetch_overpass.count_features(self.target), 7)

    def test_budget_smaller_than_one_request_starts_nothing(self):
        # 1 minute is less than one worst-case request with timeout 60 (20 + 90 + 1.5 s)
        result = self.fetch([{"type": "node", "id": 5, "lat": 50.0, "lon": 10.0}], time_budget_minutes=1)
        self.assertEqual(result, 0)
        self.assertEqual(fetch_overpass.count_features(self.target), 7)

    def test_task_gets_the_deadline(self):
        seen = {}

        def fake_request(*args, **kwargs):
            seen["deadline"] = kwargs.get("deadline")
            return {"elements": [{"type": "node", "id": 5, "lat": 50.0, "lon": 10.0}]}

        with mock.patch.object(fetch_overpass, "request_with_retry", fake_request):
            quiet(fetch_overpass.run, skip_smoke_test=True, skip_manifest=True, time_budget_minutes=30)
        self.assertIsNotNone(seen["deadline"])


class StaleSelectionTest(unittest.TestCase):
    def test_parse_git_log_dates_keeps_the_newest_commit_per_path(self):
        output = (
            "\x002026-11-19T10:38:59+00:00\n\nresources/geojson/kyrgyzstan/fuel.geojson\n"
            "\x002026-05-01T08:00:00+02:00\n\nresources/geojson/kyrgyzstan/fuel.geojson\n"
            "resources/geojson/germany/de-be/fuel.geojson\n"
        )
        dates = check_stale_json.parse_git_log_dates(output)
        self.assertEqual(dates["resources/geojson/kyrgyzstan/fuel.geojson"].day, 19)
        self.assertEqual(dates["resources/geojson/germany/de-be/fuel.geojson"].month, 5)

    def targets(self):
        return [
            {"path": "resources/geojson/x/a.geojson", "reason": "older_than_threshold", "age_days": 30},
            {"path": "resources/geojson/x/b.geojson", "reason": "older_than_threshold", "age_days": 90},
            {"path": "resources/geojson/x/c.geojson", "reason": "missing_file"},
            {"path": "resources/geojson/x/d.geojson", "reason": "older_than_threshold", "age_days": 60},
        ]

    def test_problem_files_first_then_oldest(self):
        selected = check_stale_json.select_targets(self.targets())
        self.assertEqual([t["path"][-9:] for t in selected], ["c.geojson", "b.geojson", "d.geojson", "a.geojson"])

    def test_max_targets_keeps_the_oldest(self):
        selected = check_stale_json.select_targets(self.targets(), max_targets=2)
        self.assertEqual([t["path"][-9:] for t in selected], ["c.geojson", "b.geojson"])

    def test_rotation_covers_every_file_once_per_cycle(self):
        targets = [{"path": f"resources/geojson/r{i}/fuel.geojson", "reason": "older_than_threshold", "age_days": i} for i in range(200)]
        seen = []
        for index in range(4):
            seen += [t["path"] for t in check_stale_json.select_targets(targets, rotation_slots=4, rotation_index=index)]
        self.assertEqual(sorted(seen), sorted(t["path"] for t in targets))

    def test_rotation_keeps_problem_files(self):
        targets = self.targets()
        problem_slot = check_stale_json.rotation_slot(targets[2]["path"], 4)
        other_index = (problem_slot + 1) % 4
        selected = check_stale_json.select_targets(targets, rotation_slots=4, rotation_index=other_index)
        self.assertIn(targets[2], selected)

    def test_rotation_index_advances_weekly(self):
        monday = datetime(2026, 12, 28, 2, 17, tzinfo=timezone.utc)
        index = check_stale_json.current_rotation_index(monday, 4)
        self.assertEqual(check_stale_json.current_rotation_index(monday + timedelta(days=7), 4), (index + 1) % 4)
        self.assertEqual(check_stale_json.current_rotation_index(monday + timedelta(days=28), 4), index)


class CompareCountsTest(unittest.TestCase):
    def test_classification(self):
        entries = [
            ("resources/geojson/x/drop.geojson", feature_collection(40), feature_collection(0)),
            ("resources/geojson/x/loss.geojson", feature_collection(100), feature_collection(60)),
            ("resources/geojson/x/fine.geojson", feature_collection(100), feature_collection(75)),
            ("resources/geojson/x/small.geojson", feature_collection(10), feature_collection(2)),
            ("resources/geojson/x/gone.geojson", feature_collection(10), None),
            ("resources/geojson/x/broken.geojson", feature_collection(10), "{"),
            ("resources/geojson/x/new.geojson", None, feature_collection(5)),
        ]
        report = compare_geojson_counts.compare(entries)
        kinds = {row["path"].split("/")[-1]: row["kind"] for row in report["suspicious"]}
        self.assertEqual(
            kinds,
            {"drop.geojson": "dropped_to_zero", "loss.geojson": "large_loss", "gone.geojson": "removed", "broken.geojson": "invalid"},
        )
        self.assertEqual(len(report["severe"]), 3)
        self.assertEqual(report["new_files"], 1)
        markdown = compare_geojson_counts.format_markdown(report, "HEAD")
        self.assertIn("| `x/loss.geojson` | 100 | 60 | -40% | large loss |", markdown)

    def test_against_a_git_repository(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            env = {**os.environ, "GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@example.com",
                   "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@example.com"}
            data = root / "resources" / "geojson" / "x"
            data.mkdir(parents=True)
            (data / "a.geojson").write_text(feature_collection(80), encoding="utf-8")
            subprocess.run(["git", "init", "-q"], cwd=root, check=True, env=env)
            subprocess.run(["git", "add", "."], cwd=root, check=True, env=env)
            subprocess.run(["git", "commit", "-q", "-m", "data"], cwd=root, check=True, env=env)
            (data / "a.geojson").write_text(feature_collection(0), encoding="utf-8")
            (data / "b.geojson").write_text(feature_collection(3), encoding="utf-8")
            paths = compare_geojson_counts.changed_paths("HEAD", root=root)
            self.assertEqual(paths, ["resources/geojson/x/a.geojson", "resources/geojson/x/b.geojson"])
            self.assertEqual(compare_geojson_counts.count_from_text(compare_geojson_counts.read_base("HEAD", paths[0], root)), 80)

    def test_revert_severe_keeps_the_rest(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            env = {**os.environ, "GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@example.com",
                   "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@example.com"}
            data = root / "resources" / "geojson" / "x"
            data.mkdir(parents=True)
            (data / "a.geojson").write_text(feature_collection(80), encoding="utf-8")
            (data / "b.geojson").write_text(feature_collection(10), encoding="utf-8")
            subprocess.run(["git", "init", "-q"], cwd=root, check=True, env=env)
            subprocess.run(["git", "add", "."], cwd=root, check=True, env=env)
            subprocess.run(["git", "commit", "-q", "-m", "data"], cwd=root, check=True, env=env)
            (data / "a.geojson").write_text(feature_collection(0), encoding="utf-8")   # dropped to 0
            (data / "b.geojson").write_text(feature_collection(12), encoding="utf-8")  # fine
            (data / "c.geojson").write_text("{", encoding="utf-8")                     # new and invalid
            subprocess.run(["git", "add", "."], cwd=root, check=True, env=env)
            paths = compare_geojson_counts.changed_paths("HEAD", root=root)
            entries = [(path, compare_geojson_counts.read_base("HEAD", path, root), compare_geojson_counts.read_new(path, root)) for path in paths]
            report = compare_geojson_counts.compare(entries)
            reverted = quiet(compare_geojson_counts.revert_severe, report, "HEAD", root)
            self.assertEqual(sorted(row["path"][-9:] for row in reverted), ["a.geojson", "c.geojson"])
            self.assertEqual(compare_geojson_counts.changed_paths("HEAD", root=root), ["resources/geojson/x/b.geojson"])
            self.assertEqual(compare_geojson_counts.count_from_text((data / "a.geojson").read_text(encoding="utf-8")), 80)
            self.assertFalse((data / "c.geojson").exists())
            self.assertIn("left out of this update", compare_geojson_counts.format_markdown(report, "HEAD"))


class StaleRunnerTest(unittest.TestCase):
    def run_main(self, targets, extra_args=(), outcome=(False, "empty_result_kept_existing")):
        with tempfile.TemporaryDirectory() as tmp:
            targets_file = Path(tmp) / "targets.json"
            targets_file.write_text(json.dumps(targets), encoding="utf-8")
            failed_file = Path(tmp) / "failed.json"
            argv = ["fetch_stale_overpass.py", "--config", "c.yml", "--targets", str(targets_file), "--retry-attempts", "3",
                    "--retry-sleep", "0", "--output-dir", str(Path(tmp) / "out"), "--failed-output", str(failed_file), *extra_args]
            runner = mock.Mock(return_value=outcome)
            with mock.patch.object(sys, "argv", argv), mock.patch.object(fetch_stale_overpass, "run_target_via_legacy_cli", runner):
                quiet(fetch_stale_overpass.main)
            return runner, json.loads(failed_file.read_text(encoding="utf-8"))

    def test_kept_existing_is_not_retried(self):
        runner, failed = self.run_main([{"country": "x", "region": "r", "category": "fuel", "path": "p"}])
        self.assertEqual(runner.call_count, 1)
        self.assertEqual(failed[0]["error"], "empty_result_kept_existing")
        self.assertFalse(failed[0]["retryable"])

    def test_time_budget_leaves_the_rest_for_the_next_run(self):
        targets = [{"country": "x", "region": f"r{i}", "category": "fuel", "path": f"p{i}"} for i in range(3)]
        # start, target 1 (600 s left), target 2 (100 s left: less than one worst-case request)
        with mock.patch.object(fetch_stale_overpass.time, "monotonic", side_effect=[0.0, 0.0, 500.0]):
            runner, failed = self.run_main(targets, ["--time-budget-minutes", "10"], outcome=(True, ""))
        self.assertEqual(runner.call_count, 1)
        self.assertEqual(runner.call_args.args[6], 10.0)  # the process gets the remaining budget
        self.assertEqual([row["error"] for row in failed], ["not_started_time_budget"] * 2)

    def test_no_retry_without_room_for_it(self):
        targets = [{"country": "x", "region": f"r{i}", "category": "fuel", "path": f"p{i}"} for i in range(2)]
        with mock.patch.object(fetch_stale_overpass.time, "monotonic", side_effect=[0.0, 0.0, 500.0]):
            runner, failed = self.run_main(targets, ["--time-budget-minutes", "10"], outcome=(False, "timeout"))
        self.assertEqual(runner.call_count, 1)
        self.assertEqual([(row["region"], row["error"], row["retryable"]) for row in failed],
                         [("r0", "timeout", True), ("r1", "not_started_time_budget", False)])

    def test_subprocess_exit_code_3_means_kept_existing(self):
        done = subprocess.CompletedProcess([], returncode=fetch_stale_overpass.EXIT_EMPTY_RESULT_KEPT, stdout="", stderr="")
        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(fetch_stale_overpass.subprocess, "run", return_value=done) as run:
            ok, error = quiet(
                fetch_stale_overpass.run_target_via_legacy_cli,
                {"country": "x", "region": "r", "category": "fuel", "path": "resources/geojson/x/r/fuel.geojson"},
                Path(tmp), False, True, True, Path(tmp) / "state.json",
            )
        self.assertEqual((ok, error), (False, "empty_result_kept_existing"))
        self.assertIn("--endpoint-state", run.call_args.args[0])


class RetryFailedFetchesTest(unittest.TestCase):
    def test_time_budget_reports_tasks_not_started(self):
        with tempfile.TemporaryDirectory() as tmp:
            failures = Path(tmp) / "failures"
            failures.mkdir()
            rows = [{"country": "x", "region_key": r, "category": "fuel", "error_type": "timeout"} for r in ("a", "b")]
            (failures / "f.jsonl").write_text("\n".join(json.dumps(row) for row in rows), encoding="utf-8")
            done = subprocess.CompletedProcess([], returncode=0)
            argv = ["retry_failed_fetches.py", "--failures-dir", str(failures), "--pause-seconds", "0", "--time-budget-minutes", "10"]
            with mock.patch.object(sys, "argv", argv), mock.patch.object(retry_failed_fetches, "ROOT", Path(tmp)), \
                    mock.patch.object(retry_failed_fetches.subprocess, "run", return_value=done) as run, \
                    mock.patch.object(retry_failed_fetches.time, "monotonic", side_effect=[0.0, 0.0, 500.0]):
                exit_code = quiet(retry_failed_fetches.main)
            after = [json.loads(line) for line in (Path(tmp) / "artifacts" / "fetch-failures-after-retry.jsonl").read_text().splitlines()]
        self.assertEqual(run.call_count, 1)
        self.assertIn("--time-budget-minutes", run.call_args.args[0])
        self.assertEqual([(row["region_key"], row["error_type"]) for row in after], [("b", "not_started_time_budget")])
        self.assertEqual(exit_code, 1)

    def test_kept_existing_files_are_not_retried(self):
        with tempfile.TemporaryDirectory() as tmp:
            rows = [
                {"country": "x", "region_key": "a", "category": "fuel", "error_type": "timeout"},
                {"country": "x", "region_key": "b", "category": "fuel", "error_type": "empty_result_guard"},
            ]
            (Path(tmp) / "f.jsonl").write_text("\n".join(json.dumps(row) for row in rows), encoding="utf-8")
            skipped = []
            tasks = retry_failed_fetches.load_tasks(Path(tmp), skipped)
        self.assertEqual([task["region_key"] for task in tasks], ["a"])
        self.assertEqual([item["region_key"] for item in skipped], ["b"])


if __name__ == "__main__":
    unittest.main()
