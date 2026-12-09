#!/usr/bin/env python3
"""End-to-end verification of the legacy data migration (app.galley -> app.sirius).

Runs the real migration driver (`core/examples/migrate_e2e`) into a throwaway
temp directory, then compares source and destination data. The source directory
is only ever opened read-only, and the temp copy is deleted on exit unless
--keep is passed.

Usage:
  scripts/verify-legacy-migration.py                     # auto-detect source
  scripts/verify-legacy-migration.py --source <dir>      # explicit source
  scripts/verify-legacy-migration.py --keep              # keep the temp copy

Exit code 0 = pass, 1 = failure.

Three comparison traps this script handles (a naive row-count diff reports
false failures on all of them):
  1. The source db keeps growing if the app is running, so counts never line up.
     Compare id sets bounded by the destination's max(created_at) instead.
  2. messages_fts holds fewer rows than messages even in the source itself
     (FTS is an index, not a mirror). Compare coverage ratio, then run
     FTS integrity-check.
  3. messages_fts_data/_idx/_docsize are internal B-tree structures and must
     never be compared across databases.
"""

from __future__ import annotations

import argparse
import os
import shutil
import sqlite3
import subprocess
import sys
import tempfile
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
DRIVER = REPO / "core" / "target" / "debug" / "examples" / "migrate_e2e"
EXCLUDED_DIRS = ("managed-ga-state/temp",)
DB_SKIP_SUFFIXES = (".db", ".db-wal", ".db-shm")


def default_source() -> Path:
    return Path.home() / "Library" / "Application Support" / "app.galley"


def query(db: Path, sql: str, args: tuple = ()) -> list:
    con = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
    try:
        return con.execute(sql, args).fetchall()
    finally:
        con.close()


def count_files(root: Path) -> tuple[int, int]:
    n = total = 0
    for dirpath, dirnames, filenames in os.walk(root):
        rel = os.path.relpath(dirpath, root)
        if any(rel == d or rel.startswith(d + os.sep) for d in EXCLUDED_DIRS):
            dirnames[:] = []
            continue
        for name in filenames:
            if name.endswith(DB_SKIP_SUFFIXES):
                continue
            try:
                total += (Path(dirpath) / name).stat().st_size
                n += 1
            except OSError:
                pass
    return n, total


class Report:
    def __init__(self) -> None:
        self.failures: list[str] = []

    def check(self, ok: bool, label: str, detail: str) -> None:
        print(f"  [{'PASS' if ok else 'FAIL'}] {label}: {detail}")
        if not ok:
            self.failures.append(label)


def ensure_driver(report: Report) -> bool:
    if DRIVER.exists():
        return True
    print(f"building {DRIVER.relative_to(REPO)} ...")
    proc = subprocess.run(
        ["cargo", "build", "--example", "migrate_e2e"],
        cwd=REPO / "core",
    )
    if proc.returncode != 0 or not DRIVER.exists():
        report.check(False, "driver build", "cargo build --example migrate_e2e failed")
        return False
    return True


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--source", type=Path, default=None, help="legacy data dir")
    ap.add_argument("--keep", action="store_true", help="keep the temp destination")
    args = ap.parse_args()

    source: Path = (args.source or default_source()).expanduser()
    report = Report()

    if not (source / "workbench.db").exists():
        report.check(False, "source", f"no workbench.db under {source}")
        return 1
    print(f"source: {source}")

    if not ensure_driver(report):
        return 1

    tmp_root = Path(tempfile.mkdtemp(prefix="sirius-migration-e2e-"))
    dest = tmp_root / "app.sirius"
    try:
        for run in (1, 2):  # second run proves idempotency
            print(f"\n=== migration run {run} ===")
            proc = subprocess.run([str(DRIVER), str(source), str(dest)])
            if proc.returncode != 0:
                report.check(False, f"run {run}", f"driver exited {proc.returncode}")
                return 1

        src_db, dst_db = source / "workbench.db", dest / "workbench.db"

        print("\n=== rows (bounded by migration cutoff) ===")
        cut = query(dst_db, "select max(created_at) from messages")[0][0]
        src_ids = {r[0] for r in query(src_db, "select id from messages where created_at<=?", (cut,))}
        dst_ids = {r[0] for r in query(dst_db, "select id from messages")}
        report.check(not (src_ids - dst_ids), "messages missing", f"{len(src_ids - dst_ids)} of {len(src_ids)}")
        report.check(not (dst_ids - src_ids), "messages extra", f"{len(dst_ids - src_ids)}")
        dupes = query(dst_db, "select count(*) from (select id from messages group by id having count(*)>1)")[0][0]
        report.check(dupes == 0, "duplicate ids", f"{dupes} groups")

        src_sessions = {r[0] for r in query(src_db, "select id from sessions")}
        dst_sessions = {r[0] for r in query(dst_db, "select id from sessions")}
        report.check(not (src_sessions - dst_sessions), "sessions missing",
                     f"{len(src_sessions - dst_sessions)} of {len(src_sessions)}")

        print("\n=== content spot check ===")
        sample = list(dst_ids)[:: max(1, len(dst_ids) // 8)][:8]
        same = sum(
            1
            for mid in sample
            if query(src_db, "select content from messages where id=?", (mid,))[:1]
            == query(dst_db, "select content from messages where id=?", (mid,))[:1]
        )
        report.check(same == len(sample), "message bodies", f"{same}/{len(sample)} identical")

        print("\n=== full-text index ===")
        try:
            con = sqlite3.connect(dst_db)
            con.execute("INSERT INTO messages_fts(messages_fts) VALUES('integrity-check')")
            con.close()
            report.check(True, "fts integrity", "integrity-check passed")
        except sqlite3.Error as exc:
            report.check(False, "fts integrity", str(exc))
        src_ratio = query(src_db, "select count(*) from messages_fts")[0][0] / max(
            1, query(src_db, "select count(*) from messages")[0][0]
        )
        dst_rows = query(dst_db, "select count(*) from messages_fts")[0][0]
        dst_distinct = query(
            dst_db, "select count(distinct message_id) from messages_fts"
        )[0][0]
        report.check(
            dst_rows == dst_distinct,
            "fts no duplicates",
            f"{dst_rows} rows / {dst_distinct} distinct message_id",
        )
        # The script runs the migration twice, so this also covers the
        # "sync new data" path. A ratio comparison is not enough on its
        # own: duplicated index rows used to inflate the ratio instead of
        # tripping it.
        dst_ratio = dst_rows / max(
            1, query(dst_db, "select count(*) from messages")[0][0]
        )
        report.check(abs(src_ratio - dst_ratio) < 0.01, "fts coverage",
                     f"src {src_ratio:.3f} vs dst {dst_ratio:.3f}")

        print("\n=== files ===")
        src_n, src_b = count_files(source)
        dst_n, dst_b = count_files(dest)
        report.check(dst_n >= src_n, "file count", f"src {src_n} vs dst {dst_n}")
        report.check(abs(src_b - dst_b) / max(1, src_b) < 0.01, "file bytes",
                     f"{src_b / 1e6:.1f}MB vs {dst_b / 1e6:.1f}MB")

        print("\n" + ("MIGRATION VERIFICATION PASSED" if not report.failures
                      else f"MIGRATION VERIFICATION FAILED: {', '.join(report.failures)}"))
        return 0 if not report.failures else 1
    finally:
        if args.keep:
            print(f"\nkept temp copy: {tmp_root}")
        else:
            shutil.rmtree(tmp_root, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
