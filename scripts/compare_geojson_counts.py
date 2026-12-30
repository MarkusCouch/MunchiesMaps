#!/usr/bin/env python3
"""Compare POI counts of changed GeoJSON files with a base commit (default HEAD).

Used by the fetch workflows before a data PR or commit: it writes a Markdown report for the PR body
and the job summary, and can fail the job.

A changed file is
- "dropped to 0": it had POIs and now has none,
- "removed": it existed and is gone,
- "invalid": it is no longer a valid FeatureCollection,
- "large loss": it had at least --min-base POIs (50) and lost more than --max-loss (30 %).

Files that dropped to 0, were removed or are invalid must not reach main unseen: the fetcher never
writes an empty result over a file with POIs (unless --allow-empty-overwrite is given on purpose), so
they point to a bug. With --revert-severe they are reset to the base version (left out of the update,
listed in the report) and the rest goes ahead; with --fail-on-severe the exit code is 1 instead.
A large loss can be real (retagging in OpenStreetMap), so it is only listed for the reviewer.
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
GEOJSON_DIR = "resources/geojson"
DEFAULT_MIN_BASE = 50
DEFAULT_MAX_LOSS = 0.30
MAX_TABLE_ROWS = 100
SEVERE_KINDS = {"dropped_to_zero", "removed", "invalid"}
KIND_LABELS = {
    "dropped_to_zero": "dropped to 0",
    "removed": "file removed",
    "invalid": "invalid file",
    "large_loss": "large loss",
}


def count_from_text(text: str | None) -> int | None:
    """Feature count of GeoJSON text; None if missing or not a valid FeatureCollection."""
    if text is None or not text.strip():
        return None
    try:
        data = json.loads(text)
    except ValueError:
        return None
    if not isinstance(data, dict) or data.get("type") != "FeatureCollection":
        return None
    features = data.get("features")
    if not isinstance(features, list):
        return None
    return len(features)


def classify_change(
    path: str,
    base: int | None,
    new: int | None,
    *,
    base_exists: bool,
    new_exists: bool,
    min_base: int = DEFAULT_MIN_BASE,
    max_loss: float = DEFAULT_MAX_LOSS,
) -> dict[str, Any]:
    """Describe one file's change; ``kind`` is None when nothing is suspicious."""
    kind = None
    if base_exists and not new_exists:
        kind = "removed"
    elif new_exists and new is None:
        kind = "invalid"
    elif base and new == 0:
        kind = "dropped_to_zero"
    elif base is not None and new is not None and base >= min_base and base > 0:
        if (base - new) / base > max_loss:
            kind = "large_loss"
    change = None
    if base and new is not None:
        change = (new - base) / base
    return {"path": path, "base": base, "new": new, "change": change, "kind": kind, "base_exists": base_exists}


def compare(
    entries: list[tuple[str, str | None, str | None]],
    min_base: int = DEFAULT_MIN_BASE,
    max_loss: float = DEFAULT_MAX_LOSS,
) -> dict[str, Any]:
    """entries: (path, base text or None if absent, new text or None if absent)."""
    rows = []
    for path, base_text, new_text in entries:
        rows.append(
            classify_change(
                path,
                count_from_text(base_text),
                count_from_text(new_text),
                base_exists=base_text is not None,
                new_exists=new_text is not None,
                min_base=min_base,
                max_loss=max_loss,
            )
        )
    suspicious = [row for row in rows if row["kind"]]
    suspicious.sort(key=lambda row: (row["kind"] not in SEVERE_KINDS, row["change"] if row["change"] is not None else -1))
    return {
        "files_changed": len(rows),
        "pois_before": sum(row["base"] or 0 for row in rows),
        "pois_after": sum(row["new"] or 0 for row in rows),
        "new_files": sum(1 for _, base_text, new_text in entries if base_text is None and new_text is not None),
        "suspicious": suspicious,
        "severe": [row for row in suspicious if row["kind"] in SEVERE_KINDS],
        "reverted": [],
        "min_base": min_base,
        "max_loss": max_loss,
    }


def format_markdown(report: dict[str, Any], base_ref: str) -> str:
    before = report["pois_before"]
    after = report["pois_after"]
    net = after - before
    reverted = report.get("reverted") or []
    severe_action = "left out, kept as in the base" if reverted else "blocks the update"
    lines = [
        "### POI counts compared with " + f"`{base_ref}`",
        "",
        f"- Changed GeoJSON files: **{report['files_changed']}**"
        + (f" (new: {report['new_files']})" if report["new_files"] else ""),
        f"- POIs in these files: {before:,} → {after:,} ({'+' if net >= 0 else ''}{net:,})",
        f"- Flagged: dropped to 0, removed or invalid ({severe_action}); "
        f"at least {report['min_base']} POIs and more than {report['max_loss']:.0%} lost (please check).",
        "",
    ]
    suspicious = report["suspicious"]
    if not suspicious:
        lines.append("No suspicious changes.")
        return "\n".join(lines) + "\n"
    if reverted:
        lines += [
            f"**{len(reverted)} file(s) left out of this update** (reset to `{base_ref}`; the counts above "
            "are before the reset): " + ", ".join(f"`{row['path'].removeprefix(GEOJSON_DIR + '/')}`" for row in reverted),
            "",
        ]
    blocking = "" if reverted else (f", {len(report['severe'])} blocking" if report["severe"] else "")
    lines += [
        f"**{len(suspicious)} suspicious change(s)**" + blocking + ":",
        "",
        "| File | Before | After | Change | Finding |",
        "|---|---:|---:|---:|---|",
    ]
    for row in suspicious[:MAX_TABLE_ROWS]:
        path = row["path"].removeprefix(GEOJSON_DIR + "/")
        change = f"{row['change']:+.0%}" if row["change"] is not None else "–"
        base = "–" if row["base"] is None else f"{row['base']:,}"
        new = "–" if row["new"] is None else f"{row['new']:,}"
        lines.append(f"| `{path}` | {base} | {new} | {change} | {KIND_LABELS[row['kind']]} |")
    if len(suspicious) > MAX_TABLE_ROWS:
        lines.append(f"| … {len(suspicious) - MAX_TABLE_ROWS} more | | | | |")
    return "\n".join(lines) + "\n"


def git(args: list[str], root: Path) -> subprocess.CompletedProcess:
    return subprocess.run(["git", "-c", "core.quotepath=off", *args], cwd=root, capture_output=True, text=True)


def changed_paths(base_ref: str, root: Path = ROOT, path: str = GEOJSON_DIR) -> list[str]:
    """GeoJSON files that differ from base_ref (staged, unstaged or untracked)."""
    diff = git(["diff", "--name-only", base_ref, "--", path], root)
    if diff.returncode != 0:
        raise SystemExit(f"git diff failed: {diff.stderr.strip()}")
    untracked = git(["ls-files", "--others", "--exclude-standard", "--", path], root)
    names = set(diff.stdout.split("\n")) | set(untracked.stdout.split("\n"))
    return sorted(name.strip() for name in names if name.strip().endswith(".geojson"))


def read_base(base_ref: str, rel_path: str, root: Path = ROOT) -> str | None:
    proc = git(["show", f"{base_ref}:{rel_path}"], root)
    return proc.stdout if proc.returncode == 0 else None


def read_new(rel_path: str, root: Path = ROOT) -> str | None:
    path = root / rel_path
    return path.read_text(encoding="utf-8") if path.exists() else None


def revert_file(rel_path: str, base_ref: str, base_exists: bool, root: Path = ROOT) -> None:
    """Reset a file to base_ref (index and working tree); a file new since base_ref is removed."""
    if base_exists:
        proc = git(["checkout", base_ref, "--", rel_path], root)
        if proc.returncode != 0:
            raise SystemExit(f"git checkout {base_ref} -- {rel_path} failed: {proc.stderr.strip()}")
        return
    git(["rm", "-q", "--cached", "--ignore-unmatch", "--", rel_path], root)
    (root / rel_path).unlink(missing_ok=True)


def revert_severe(report: dict[str, Any], base_ref: str, root: Path = ROOT) -> list[dict[str, Any]]:
    """Reset every file with a blocking finding to base_ref; returns the reset rows."""
    for row in report["severe"]:
        revert_file(row["path"], base_ref, row["base_exists"], root)
        print(f"[revert] {row['path']}: {KIND_LABELS[row['kind']]} -> reset to {base_ref}")
    report["reverted"] = list(report["severe"])
    return report["reverted"]


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--base-ref", default="HEAD")
    p.add_argument("--min-base", type=int, default=DEFAULT_MIN_BASE)
    p.add_argument("--max-loss", type=float, default=DEFAULT_MAX_LOSS, help="fraction, e.g. 0.3")
    p.add_argument("--markdown-output", help="write the Markdown report here (e.g. for the PR body)")
    p.add_argument("--json-output", help="write the full report as JSON here")
    p.add_argument("--fail-on-severe", action="store_true", help="exit 1 if a file dropped to 0, was removed or is invalid")
    p.add_argument(
        "--revert-severe",
        action="store_true",
        help="reset such files to --base-ref and go on with the rest (takes precedence over --fail-on-severe)",
    )
    args = p.parse_args(argv)

    entries = [
        (rel_path, read_base(args.base_ref, rel_path), read_new(rel_path)) for rel_path in changed_paths(args.base_ref)
    ]
    report = compare(entries, args.min_base, args.max_loss)
    if args.revert_severe and report["severe"]:
        revert_severe(report, args.base_ref)
    markdown = format_markdown(report, args.base_ref)
    print(markdown)
    if args.markdown_output:
        Path(args.markdown_output).parent.mkdir(parents=True, exist_ok=True)
        Path(args.markdown_output).write_text(markdown, encoding="utf-8")
    if args.json_output:
        Path(args.json_output).parent.mkdir(parents=True, exist_ok=True)
        Path(args.json_output).write_text(json.dumps(report, indent=2), encoding="utf-8")
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as handle:
            handle.write(markdown + "\n")
    if report["reverted"]:
        in_actions = os.environ.get("GITHUB_ACTIONS") == "true"
        for row in report["reverted"]:
            message = f"{row['path']}: {KIND_LABELS[row['kind']]} (before {row['base']}, after {row['new']}); left out of the update"
            print(f"::warning::{message}" if in_actions else f"[warn] {message}")
    if args.fail_on_severe and report["severe"] and not report["reverted"]:
        in_actions = os.environ.get("GITHUB_ACTIONS") == "true"
        for row in report["severe"]:
            message = f"{row['path']}: {KIND_LABELS[row['kind']]} (before {row['base']}, after {row['new']})"
            print(f"::error::{message}" if in_actions else f"[error] {message}")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
