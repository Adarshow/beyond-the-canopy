"""Fit, validate and export the Ghost Population mission completely offline."""

import argparse
from pathlib import Path

from app import config
from app.ghost_population.service import GhostStore, bundle_bytes, occupancy_csv, plan_csv


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--datasets", type=Path, default=config.GHOST_DATASETS)
    parser.add_argument("--artifacts", type=Path, default=config.ARTIFACTS)
    parser.add_argument("--rebuild", action="store_true")
    args = parser.parse_args()
    store = GhostStore(args.datasets, args.artifacts)
    snapshot = store.get(rebuild=args.rebuild)
    output = store.cache.parent
    (output / "occupancy_predictions.csv").write_bytes(occupancy_csv(snapshot))
    (output / "blind_occupancy_predictions.csv").write_bytes(occupancy_csv(snapshot, "BLIND"))
    (output / "field_verification_plan.csv").write_bytes(plan_csv(snapshot["verification_plan"]))
    (output / "ghost_population_mission.zip").write_bytes(bundle_bytes(snapshot))
    metrics = snapshot["evaluation"]["cross_validation"]["models"]
    plan = snapshot["verification_plan"]
    print(f"Fit {snapshot['overview']['predictions']} occupancy predictions. Outputs: {output}")
    print(f"Grouped CAL Brier: naive {metrics['naive']['brier']:.3f}, "
          f"independent {metrics['independent']['brier']:.3f}, dynamic {metrics['dynamic']['brier']:.3f}")
    print(f"Verified {len(plan['selected'])} BLIND sites at {plan['spent']}/{plan['budget']} units: {plan['region_counts']}")


if __name__ == "__main__":
    main()
