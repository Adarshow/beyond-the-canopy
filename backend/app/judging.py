"""Build the evidence manifest shared by the offline CLI and the judging endpoint."""

import json
from pathlib import Path

from app.ghost_population.service import analysis_runtime
from app.ghost_population.verification import verify_snapshot


def submission_report(snapshot, artifacts: Path):
    ghost = verify_snapshot(snapshot)
    try:
        benchmark = json.loads((artifacts / "public-benchmark-results.json").read_text(encoding="utf-8"))
        public_benchmark = {
            "status": "recorded",
            "total": benchmark["total"],
            "exact_matches": benchmark["exact_matches"],
            "accuracy_percent": benchmark["accuracy_percent"],
            "known_exact_matches": benchmark["known_exact_matches"],
            "known_cases": benchmark["known_cases"],
            "noise_exact_matches": benchmark["noise_exact_matches"],
            "noise_cases": benchmark["noise_cases"],
            "wrong_named": benchmark["wrong_named"],
            "uncertain_or_unfamiliar_known_cases": benchmark["uncertain_or_unfamiliar_known_cases"],
            "source": benchmark["benchmark"],
        }
    except (OSError, ValueError, KeyError, TypeError):
        public_benchmark = {"status": "unavailable"}
    try:
        record = json.loads((artifacts / "rehearsal.json").read_text(encoding="utf-8"))
        if record.get("status") != "completed":
            raise ValueError("Rehearsal is incomplete")
        rehearsal = {
            "status": "recorded",
            "core_passed": record["core_passed"],
            "core_checks": record["core_cases"],
            "stress_probes": [{"case": row["case"], "passed": row["passed"], "observed": row["observed"]}
                              for row in record["cases"] if row["cohort"] == "Stress probe"],
        }
    except (OSError, ValueError, KeyError, AttributeError, TypeError):
        rehearsal = {"status": "unavailable", "reproduce": "python -m scripts.run_judge --rehearse"}
    return {
        "schema_version": 1,
        "project": "Beyond the Canopy",
        "mission": "OOTY HACKS 2026 Mission 02",
        "runtime": analysis_runtime(),
        "ghost_population": ghost,
        "public_media_rehearsal": rehearsal,
        "public_benchmark": public_benchmark,
        "private_media_evaluation": {"status": "unmeasured_in_this_report", "endpoint": "/api/evaluation"},
        "entry_points": {
            "recognition_dashboard": "/species-recognition", "ghost_dashboard": "/ghost-population",
            "public_rehearsal": "/api/rehearsal", "cal_metrics": "/api/ghost/evaluation",
            "occupancy_csv": "/api/ghost/exports/occupancy.csv?split=BLIND",
            "mission_zip": "/api/ghost/exports/mission.zip", "openapi": "/openapi.json",
        },
    }
