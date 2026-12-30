#!/usr/bin/env python3
"""List GeoJSON files that need a refresh, best candidates first.

Age of a file = committer date of the last commit that touched it (needs the full git history:
actions/checkout with fetch-depth: 0). A target is

- a file that is missing, empty or invalid (always, first), or
- a valid file older than --days (with --days -1: every file).

Valid empty FeatureCollections count as targets on every run unless --exclude-empty is given; then
they are treated like any other file (refreshed by age).

Order: problem files first, then the oldest files. --max-targets keeps the first N.

--rotation-slots N splits the files into N fixed groups (by a hash of the path) and only takes the
group of the current week (weeks since 1970-01-01 modulo N), plus problem files. A file whose content
did not change keeps its old commit date, so without the rotation the same unchanged files would be
the "oldest" every week and crowd out the rest; with it every file comes up once every N weeks.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
import zlib
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import yaml

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
if str(ROOT / "fetch_data") not in sys.path:
    sys.path.insert(0, str(ROOT / "fetch_data"))
from fetch_data import fetch_overpass  # noqa: E402

GEOJSON_DIR = "resources/geojson"
# Reasons that make a file a target whatever its age; they come first.
PROBLEM_REASONS = {
    "missing_file",
    "empty_file",
    "invalid_json",
    "invalid_geojson",
    "missing_features",
    "no_git_commit_date",
}
SECONDS_PER_WEEK = 7 * 24 * 3600


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--config", required=True)
    p.add_argument("--days", required=True, type=int, help="age threshold in days, or -1 for all files")
    p.add_argument("--country")
    p.add_argument("--category")
    p.add_argument("--output", required=True)
    p.add_argument("--include-empty", dest="include_empty", action="store_true", default=True)
    p.add_argument("--exclude-empty", dest="include_empty", action="store_false")
    p.add_argument("--max-targets", type=int, help="keep only the first N targets (problem files, then oldest)")
    p.add_argument("--rotation-slots", type=int, default=0, help="take only this week's group of N (0 = off)")
    p.add_argument("--rotation-index", type=int, help="group to take (default: weeks since 1970-01-01 mod N)")
    p.add_argument("--allow-shallow", action="store_true", help="accept a shallow clone (ages are then wrong)")
    return p.parse_args(argv)


def validate_days(days: int) -> None:
    if days == 0 or days < -1:
        raise SystemExit("--days must be -1 or a positive integer")


def parse_git_log_dates(output: str) -> dict[str, datetime]:
    """Parse `git log --format=%x00%cI --name-only` output: last commit date per path."""
    dates: dict[str, datetime] = {}
    for chunk in output.split("\x00"):
        lines = chunk.strip("\n").split("\n")
        if not lines or not lines[0].strip():
            continue
        try:
            commit_date = datetime.fromisoformat(lines[0].strip().replace("Z", "+00:00"))
        except ValueError:
            continue
        for line in lines[1:]:
            path = line.strip()
            if path and path not in dates:
                dates[path] = commit_date
    return dates


def is_shallow_repository(root: Path = ROOT) -> bool:
    proc = subprocess.run(
        ["git", "rev-parse", "--is-shallow-repository"], cwd=root, capture_output=True, text=True
    )
    return proc.returncode == 0 and proc.stdout.strip() == "true"


def collect_commit_dates(root: Path = ROOT, path: str = GEOJSON_DIR) -> dict[str, datetime]:
    """Last commit date of every file below `path`, in one git call."""
    proc = subprocess.run(
        ["git", "-c", "core.quotepath=off", "log", "--format=%x00%cI", "--name-only", "--", path],
        cwd=root,
        capture_output=True,
        text=True,
    )
    if proc.returncode != 0:
        print(f"[warn] git log failed: {proc.stderr.strip()}")
        return {}
    return parse_git_log_dates(proc.stdout)


def rotation_slot(path: str, slots: int) -> int:
    """Fixed group of a file for --rotation-slots (stable across runs and machines)."""
    return zlib.crc32(path.encode("utf-8")) % slots


def current_rotation_index(now: datetime, slots: int) -> int:
    return int(now.timestamp() // SECONDS_PER_WEEK) % slots


def select_targets(
    targets: list[dict[str, Any]],
    max_targets: int | None = None,
    rotation_slots: int = 0,
    rotation_index: int = 0,
) -> list[dict[str, Any]]:
    """Problem files first, then oldest first; optional weekly rotation group and limit."""
    candidates = []
    for position, item in enumerate(targets):
        is_problem = item.get("reason") in PROBLEM_REASONS
        if rotation_slots > 0 and not is_problem:
            if rotation_slot(str(item["path"]), rotation_slots) != rotation_index:
                continue
        age = item.get("age_days")
        # Problem files first (config order), then by age, oldest first; unknown ages before known ones.
        key = (0 if is_problem else 1, 0 if age is None else 1, -(age or 0), position)
        candidates.append((key, item))
    candidates.sort(key=lambda pair: pair[0])
    selected = [item for _, item in candidates]
    if max_targets is not None and max_targets >= 0:
        selected = selected[:max_targets]
    return selected


def geojson_issue(path: Path, include_empty: bool) -> str | None:
    if not path.exists():
        return "missing_file"
    if path.stat().st_size == 0:
        return "empty_file"
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001
        return "invalid_json"
    if not isinstance(data, dict) or data.get("type") != "FeatureCollection":
        return "invalid_geojson"
    if "features" not in data:
        return "missing_features"
    if not isinstance(data.get("features"), list):
        return "invalid_geojson"
    if include_empty and len(data["features"]) == 0:
        return "empty_features"
    return None


def build_targets(
    cfg: dict[str, Any],
    days: int,
    include_empty: bool,
    commit_dates: dict[str, datetime],
    now: datetime,
    country_filter: str | None = None,
    category_filter: str | None = None,
    root: Path = ROOT,
) -> list[dict[str, Any]]:
    regions = fetch_overpass.normalize_regions(cfg)
    categories = cfg.get("categories", {})
    if not isinstance(categories, dict):
        raise SystemExit("categories must be object")
    targets: list[dict[str, Any]] = []
    seen: set[tuple[str, str, str, str]] = set()
    for region in regions:
        country = str(region.get("country", "")).strip().lower()
        if country_filter and country != country_filter.strip().lower():
            continue
        region_id = str(region.get("region") or region.get("id"))
        for category in categories.keys():
            if category_filter and category != category_filter:
                continue
            rel_path = f"{GEOJSON_DIR}/{str(region['path']).strip('/')}/{category}.geojson"
            reason = geojson_issue(root / rel_path, include_empty)
            commit_dt = None
            age_days = None
            if reason is None:
                commit_dt = commit_dates.get(rel_path)
                if commit_dt is None:
                    reason = "no_git_commit_date"
                else:
                    age_days = (now - commit_dt.astimezone(timezone.utc)).days
                    if days == -1:
                        reason = "full_refresh"
                    elif age_days > days:
                        reason = "older_than_threshold"
            if not reason:
                continue
            key = (country, region_id, category, rel_path)
            if key in seen:
                continue
            seen.add(key)
            item: dict[str, Any] = {
                "country": country,
                "region": region_id,
                "category": category,
                "path": rel_path,
                "reason": reason,
            }
            if commit_dt is not None:
                item["last_commit_date"] = commit_dt.isoformat()
            if age_days is not None:
                item["age_days"] = age_days
            targets.append(item)
    return targets


def main(argv: list[str] | None = None) -> None:
    a = parse_args(argv)
    validate_days(a.days)
    if a.rotation_slots < 0:
        raise SystemExit("--rotation-slots must be >= 0")
    if is_shallow_repository():
        message = (
            "This is a shallow clone: file ages from git would be wrong "
            "(use actions/checkout with fetch-depth: 0, or `git fetch --unshallow`)."
        )
        if a.days != -1 and not a.allow_shallow:
            raise SystemExit(f"[error] {message} Pass --allow-shallow to continue anyway.")
        print(f"[warn] {message}")
    cfg = yaml.safe_load(Path(a.config).read_text(encoding="utf-8")) or {}
    now = datetime.now(timezone.utc)
    commit_dates = collect_commit_dates()
    targets = build_targets(cfg, a.days, a.include_empty, commit_dates, now, a.country, a.category)

    rotation_index = 0
    if a.rotation_slots > 0:
        rotation_index = (
            a.rotation_index % a.rotation_slots
            if a.rotation_index is not None
            else current_rotation_index(now, a.rotation_slots)
        )
    selected = select_targets(targets, a.max_targets, a.rotation_slots, rotation_index)

    out = Path(a.output)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(selected, indent=2, ensure_ascii=False), encoding="utf-8")

    reasons: dict[str, int] = {}
    for item in selected:
        reasons[item["reason"]] = reasons.get(item["reason"], 0) + 1
    ages = [item["age_days"] for item in selected if item.get("age_days") is not None]
    rotation_text = f" | rotation group {rotation_index + 1}/{a.rotation_slots}" if a.rotation_slots else ""
    print(
        f"[stale] candidates={len(targets)} | selected={len(selected)}"
        + (f" (max {a.max_targets})" if a.max_targets is not None else "")
        + rotation_text
        + f" | reasons={json.dumps(reasons, sort_keys=True)}"
        + (f" | age_days oldest={max(ages)} newest={min(ages)}" if ages else "")
    )
    print(f"wrote {len(selected)} targets to {out}")


if __name__ == "__main__":
    main()
