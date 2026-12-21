"""Reproduce the submission evidence offline and exit nonzero if Ghost checks fail."""

import argparse
import json
from pathlib import Path

from app import config
from app.ghost_population.service import GhostStore
from app.judging import submission_report
from app.ml.embeddings import write_json


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--datasets", type=Path, default=config.GHOST_DATASETS)
    parser.add_argument("--artifacts", type=Path, default=config.ARTIFACTS)
    parser.add_argument("--rebuild", action="store_true", help="Refit the model instead of reading the cached snapshot.")
    args = parser.parse_args()
    snapshot = GhostStore(args.datasets, args.artifacts).get(rebuild=args.rebuild)
    report = submission_report(snapshot, args.artifacts)
    write_json(args.artifacts / "submission_verification.json", report)
    print(json.dumps(report, indent=2, allow_nan=False))
    return int(report["ghost_population"]["status"] != "passed")


if __name__ == "__main__":
    raise SystemExit(main())
