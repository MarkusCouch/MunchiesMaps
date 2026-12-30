#!/usr/bin/env python3
"""Fetch a list of stale targets (from scripts/check_stale_json.py) one by one.

Each target runs fetch_overpass.py in its own process; they share one endpoint state file, so an
endpoint that was demoted for one target is not tried first again for the next one.
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
# fetch_overpass.py exit code: only an empty result that was not written over existing data.
EXIT_EMPTY_RESULT_KEPT = 3
# A new attempt needs room for at least one worst-case Overpass request (connect 20 s + read 210 s +
# jitter, see fetch_overpass.worst_case_request_seconds); the process gets the rest of the budget and
# starts no request that could run past it.
MIN_SECONDS_FOR_ATTEMPT = 240


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser()
    p.add_argument('--config', required=True)
    p.add_argument('--targets', required=True)
    p.add_argument('--retry-attempts', type=int, default=3)
    p.add_argument('--retry-sleep', type=int, default=60)
    p.add_argument('--output-dir', required=True)
    p.add_argument('--failed-output', required=True)
    p.add_argument('--debug', action='store_true')
    p.add_argument('--skip-smoke-test', action='store_true')
    p.add_argument('--skip-manifest', action='store_true')
    p.add_argument('--total-country-targets', type=int)
    p.add_argument('--endpoint-state', help='JSON file shared by all targets (default: next to --failed-output)')
    p.add_argument(
        '--time-budget-minutes',
        type=float,
        help='Finish within this many minutes: no attempt starts without room for one worst-case request, '
        'each process gets the rest of the budget; targets left over are reported as not started',
    )
    return p.parse_args()


def load_targets(path: Path) -> list[dict]:
    if not path.exists():
        raise SystemExit(f'targets file not found: {path}')
    data = json.loads(path.read_text(encoding='utf-8'))
    if not isinstance(data, list):
        raise SystemExit('targets file must contain a JSON list')
    return data


def run_target_via_legacy_cli(
    target: dict,
    output_dir: Path,
    debug: bool,
    skip_smoke_test: bool,
    skip_manifest: bool,
    endpoint_state: Path | None = None,
    time_budget_minutes: float | None = None,
) -> tuple[bool, str]:
    country = str(target.get('country', '')).strip()
    region = str(target.get('region', '')).strip()
    category = str(target.get('category', '')).strip()
    rel_path = Path(str(target.get('path', '')).strip())

    if not country or not region or not category:
        return False, 'missing_target_fields(country/region/category)'
    if not rel_path.parts:
        return False, 'missing_target_path'

    cmd = [
        sys.executable,
        'fetch_data/fetch_overpass.py',
        '--countries', country,
        '--regions', region,
        '--layers', category,
    ]

    if debug:
        print(f"[debug] target country={country} region={region} category={category}")
        print(f"[debug] output_path={output_dir / rel_path}")
        print('[debug] fetch_impl=legacy_cli fetch_data/fetch_overpass.py')
        print(f"[debug] command={' '.join(cmd)}")
    if skip_smoke_test:
        cmd.append('--skip-smoke-test')
    if skip_manifest:
        cmd.append('--skip-manifest')
    if endpoint_state is not None:
        cmd += ['--endpoint-state', str(endpoint_state)]
    if time_budget_minutes is not None:
        cmd += ['--time-budget-minutes', f'{time_budget_minutes:.2f}']

    proc = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
    if proc.stdout:
        print(proc.stdout, end='')
    if proc.stderr:
        print(proc.stderr, end='', file=sys.stderr)

    if debug:
        endpoint_lines = [
            line for line in proc.stdout.splitlines()
            if '[run] Endpoints:' in line or line.startswith('[req]') or line.startswith('[smoke]')
        ]
        for line in endpoint_lines:
            print(f'[debug] {line}')
        if proc.returncode != 0:
            print(f'[debug] exception_class=SubprocessError exception_message=legacy_fetch_exit_{proc.returncode}')

    src = ROOT / rel_path
    dst = output_dir / rel_path
    if proc.returncode == 0 and src.exists():
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dst)
        return True, ''
    if proc.returncode == 0 and not src.exists():
        return False, 'legacy_fetch_missing_expected_output'
    if proc.returncode == EXIT_EMPTY_RESULT_KEPT:
        return False, 'empty_result_kept_existing'

    err = f'legacy_fetch_exit_code={proc.returncode}'
    for line in reversed(proc.stdout.splitlines()):
        if 'All Overpass endpoints failed.' in line or '[fail]' in line or '[error]' in line:
            err = line.strip()
            break
    return False, err


def main() -> None:
    args = parse_args()
    targets = load_targets(Path(args.targets))
    out_dir = Path(args.output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    failed_path = Path(args.failed_output)
    endpoint_state = Path(args.endpoint_state) if args.endpoint_state else failed_path.parent / 'endpoint-state.json'
    started = time.monotonic()
    deadline = started + args.time_budget_minutes * 60 if args.time_budget_minutes else None

    failed: list[dict] = []
    successful = 0
    not_started = 0
    total_targets = len(targets)
    total_country_targets = args.total_country_targets or total_targets
    print(f"[run] country={targets[0].get('country') if targets else '-'} | targets={total_targets} | total_country_targets={total_country_targets}")

    def remaining_seconds() -> float | None:
        return None if deadline is None else deadline - time.monotonic()

    def mark_not_started(rest: list[dict]) -> None:
        # Not a failure: these files stay stale and are picked up again by the next run.
        for item in rest:
            row = dict(item)
            row['error'] = 'not_started_time_budget'
            row['retryable'] = False
            failed.append(row)

    for index, target in enumerate(targets, start=1):
        ok = False
        attempted = False
        out_of_time = False
        last_error = 'unknown'
        country_progress = index if index <= total_country_targets else total_country_targets
        print(
            f"[target-progress] country=({country_progress}/{total_country_targets}) | "
            f"| country={target.get('country')} | region={target.get('region')} | category={target.get('category')}"
        )
        for attempt in range(1, args.retry_attempts + 1):
            remaining = remaining_seconds()
            if remaining is not None and remaining < MIN_SECONDS_FOR_ATTEMPT:
                out_of_time = True
                break
            attempted = True
            ok, last_error = run_target_via_legacy_cli(
                target,
                out_dir,
                args.debug,
                args.skip_smoke_test,
                args.skip_manifest,
                endpoint_state,
                None if remaining is None else remaining / 60,
            )
            if ok:
                successful += 1
                print(
                    f"[target] success country={target.get('country')} region={target.get('region')} "
                    f"category={target.get('category')} attempt={attempt}"
                )
                break
            print(
                f"[target] failure country={target.get('country')} region={target.get('region')} "
                f"category={target.get('category')} attempt={attempt} error={last_error}"
            )
            if last_error == 'empty_result_kept_existing':
                # Repeating the query gives the same empty answer; the existing file stays.
                break
            if attempt < args.retry_attempts:
                time.sleep(args.retry_sleep * attempt)

        if not ok and attempted:
            row = dict(target)
            row['error'] = last_error
            row['retryable'] = last_error != 'empty_result_kept_existing'
            failed.append(row)
        if out_of_time:
            rest = targets[index:] if attempted else targets[index - 1:]
            not_started = len(rest)
            print(
                f"[budget] Time budget of {args.time_budget_minutes} min nearly used up; "
                f"{not_started} of {total_targets} targets not started"
            )
            mark_not_started(rest)
            break

    failed_path.parent.mkdir(parents=True, exist_ok=True)
    failed_path.write_text(json.dumps(failed, indent=2, ensure_ascii=False), encoding='utf-8')
    print(
        f"summary total={len(targets)} successful={successful} failed={len(failed) - not_started} "
        f"not_started={not_started} failed_output={failed_path}"
    )


if __name__ == '__main__':
    main()
