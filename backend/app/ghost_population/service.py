"""Build reproducible analysis snapshots shared by the CLI and the API."""

import csv
import hashlib
import io
import json
import os
import threading
import zipfile
from collections import Counter, defaultdict
from importlib.metadata import version
from pathlib import Path
from platform import python_version
from tempfile import NamedTemporaryFile

from threadpoolctl import threadpool_limits

from .data import REGIONS, SCHEMAS, WAVES, load_data
from .evaluation import BOOTSTRAPS, bootstrap, validate
from .model import Panel, fit
from .results import (
    CLASSIFICATIONS, attribution, build_cases, field_candidates, monitoring, richness_trends,
    verification_plan,
)
from .survey_design import survey_designs
from .verification import verify_snapshot


def analysis_runtime():
    return {"python": python_version(), **{package: version(package) for package in ("numpy", "scipy", "scikit-learn")}}


def analysis_fingerprint(directory, replicates):
    digest = hashlib.sha256()
    digest.update(str(replicates).encode())
    digest.update(json.dumps(analysis_runtime(), sort_keys=True).encode())
    sources = [directory / f"{name}.csv" for name in SCHEMAS]
    for file in (*sources, *sorted(Path(__file__).parent.glob("*.py"))):
        digest.update(file.name.encode())
        digest.update(file.read_bytes())
    return digest.hexdigest()


def build_snapshot(directory, replicates=BOOTSTRAPS):
    data = load_data(directory)
    panel = Panel(data)
    with threadpool_limits(limits=1, user_api="blas"):
        evaluation = validate(panel)
        inference = fit(panel, dict.fromkeys(data.cal_sites, 1))
        intervals = bootstrap(panel, replicates)
    cases = build_cases(panel, inference, intervals)
    blind = [row for row in cases if row["split"] == "BLIND"]
    p_by_key = {key: (float(p1), float(p0))
                for key, p1, p0 in zip(panel.observation_keys, inference.p1, inference.p0)}
    survey_rows = defaultdict(list)
    for survey_id, row in data.surveys.items():
        survey_rows[row["site_id"], row["wave"]].append(row)
    detail = {}
    for case in cases:
        site, sp = case["site_id"], case["species_id"]
        for wave in WAVES:
            detail[f"{site}/{sp}/{wave}"] = []
            for survey in survey_rows[site, wave]:
                key = survey["survey_id"], sp
                detector = data.detectors.get(key, {})
                p1, p0 = p_by_key.get(key, (None, None))
                detail[f"{site}/{sp}/{wave}"].append({
                    **survey, "reported_detection": detector.get("reported_detection"),
                    "model_score": detector.get("model_score"), "event_count": detector.get("event_count"),
                    "p1": p1, "p0": p0, "used": p1 is not None,
                })
    candidates = field_candidates(cases, survey_designs(cases, detail))
    plan = verification_plan(candidates)
    classifications = Counter(c["classification"] for c in blind)
    priorities = []
    for region in REGIONS:
        subset = [c for c in blind if c["region"] == region]
        regional_sites = [c for c in candidates if c["region"] == region]
        if regional_sites:
            priorities.append({
                "region": region, "likely_losses": sum(c["classification"] == "likely_genuine_loss" for c in subset),
                "ghost_populations": sum(c["classification"] == "ghost_population" for c in subset),
                "mean_site_utility": sum(c["utility"] for c in regional_sites) / len(regional_sites),
            })
    priorities.sort(key=lambda row: -row["mean_site_utility"])
    return {
        "overview": {
            **data.quality["panel"], "predictions": len(panel.keys), "blind_predictions": len(blind) * len(WAVES),
            "bootstrap_replicates": replicates,
            "classification_counts": {key: classifications[key] for key in CLASSIFICATIONS},
            "region_priorities": priorities,
        },
        "data_quality": data.quality, "coverage": monitoring(data), "occupancy": cases,
        "trends": richness_trends(cases),
        "attribution": [row for wave in WAVES[1:] for row in attribution(cases, wave)],
        "candidates": candidates, "verification_plan": plan, "evaluation": evaluation,
        "evidence": detail,
        "cleaned": {"sites": list(data.sites.values()), "species": list(data.species.values()),
                    "habitat": list(data.habitat.values())},
        "priors": [
            {"site_id": site, "species_id": species, "wave": wave,
             "initial_occupancy": float(inference.prior[i]) if wave == WAVES[0] else None,
             "persistence": float(inference.persistence[i]) if wave != WAVES[0] else None,
             "colonization": float(inference.colonization[i]) if wave != WAVES[0] else None}
            for i, (site, species, wave) in enumerate(panel.keys)
        ],
    }


class GhostStore:
    def __init__(self, directory: Path, artifacts: Path):
        self.directory = directory
        self.cache = artifacts / "ghost-population" / "snapshot.json"
        self.snapshot = None
        self.lock = threading.Lock()

    def get(self, *, rebuild=False, replicates=BOOTSTRAPS):
        with self.lock:
            fingerprint = analysis_fingerprint(self.directory, replicates)
            if not rebuild and self.snapshot and self.snapshot["fingerprint"] == fingerprint:
                return self.snapshot
            if not rebuild and self.cache.is_file():
                try:
                    with self.cache.open(encoding="utf-8") as handle:
                        snapshot = json.load(handle)
                    if snapshot.get("fingerprint") == fingerprint:
                        self.snapshot = snapshot
                        return snapshot
                except (OSError, ValueError):
                    pass
            snapshot = build_snapshot(self.directory, replicates)
            snapshot["fingerprint"] = fingerprint
            self.cache.parent.mkdir(parents=True, exist_ok=True)
            temporary = None
            try:
                with NamedTemporaryFile(mode="w", encoding="utf-8", dir=self.cache.parent, delete=False) as handle:
                    temporary = Path(handle.name)
                    json.dump(snapshot, handle, allow_nan=False, separators=(",", ":"))
                os.replace(temporary, self.cache)
            finally:
                if temporary is not None:
                    temporary.unlink(missing_ok=True)
            self.snapshot = snapshot
            return snapshot


def csv_bytes(rows, columns=None):
    stream = io.StringIO(newline="")
    columns = columns or list(rows[0])
    writer = csv.DictWriter(stream, fieldnames=columns, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(rows)
    return stream.getvalue().encode()


def occupancy_csv(snapshot, split=None):
    rows = []
    for case in snapshot["occupancy"]:
        if split and case["split"] != split:
            continue
        metadata = {k: case[k] for k in ("site_id", "species_id", "region", "guild", "split", "conservation_weight",
                                         "classification", "local_loss_probability", "local_gain_probability",
                                         "occupied_both_endpoints", "absent_both_endpoints")}
        for wave in case["waves"]:
            low, high = wave["interval"] or (None, None)
            rows.append({**metadata, **{k: v for k, v in wave.items() if k not in {"habitat", "interval"}},
                         "bootstrap_p05": low, "bootstrap_p95": high, **wave["habitat"]})
    return csv_bytes(rows)


def plan_csv(plan):
    fields = ("site_id", "region", "cost", "utility", "priority_species", "reasons", "scenario_budget",
              "required_site", "excluded_sites",
              "suggested_modality", "expected_information_bits", "alternate_modality", "alternate_information_bits")
    rows = []
    for site in plan["selected"]:
        chosen, alternate = (site["survey_options"] + [{}, {}])[:2]
        rows.append({
            **site, "priority_species": ", ".join(x["species_id"] for x in site["priority_species"]),
            "reasons": ", ".join(x["reason"] for x in site["priority_species"]),
            "scenario_budget": plan["budget"], "required_site": site["site_id"] in plan["required"],
            "excluded_sites": ", ".join(plan["excluded"]),
            "suggested_modality": chosen.get("modality"), "expected_information_bits": chosen.get("gain_bits"),
            "alternate_modality": alternate.get("modality"), "alternate_information_bits": alternate.get("gain_bits"),
        })
    return csv_bytes(rows, fields)


def bundle_bytes(snapshot):
    archive = io.BytesIO()
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as bundle:
        bundle.writestr("occupancy_predictions.csv", occupancy_csv(snapshot))
        bundle.writestr("blind_occupancy_predictions.csv", occupancy_csv(snapshot, "BLIND"))
        bundle.writestr("field_verification_plan.csv", plan_csv(snapshot["verification_plan"]))
        bundle.writestr("verification.json", json.dumps(verify_snapshot(snapshot), indent=2, allow_nan=False))
        for key in ("overview", "data_quality", "evaluation", "verification_plan", "attribution"):
            bundle.writestr(f"{key}.json", json.dumps(snapshot[key], indent=2, allow_nan=False))
        for key in ("coverage", "trends", "priors"):
            bundle.writestr(f"{key}.csv", csv_bytes(snapshot[key]))
        for key, rows in snapshot["cleaned"].items():
            bundle.writestr(f"cleaned_{key}.csv", csv_bytes(rows))
        calibrated = []
        sites = {row["site_id"]: row for row in snapshot["cleaned"]["sites"]}
        for key, surveys in snapshot["evidence"].items():
            site, species, wave = key.split("/")
            for row in surveys:
                if row["used"]:
                    calibrated.append({
                        "site_id": site, "species_id": species, "wave": wave,
                        "region": sites[site]["region"], "split": sites[site]["split"],
                        **{k: row[k] for k in ("survey_id", "modality", "reported_detection", "p1", "p0", "uptime_ratio")},
                    })
        bundle.writestr("calibrated_observations.csv", csv_bytes(
            calibrated, ("site_id", "species_id", "wave", "survey_id", "modality", "reported_detection", "p1", "p0",
                         "uptime_ratio", "region", "split")))
        bundle.writestr("run.json", json.dumps({"fingerprint": snapshot["fingerprint"], "runtime": analysis_runtime()}, indent=2))
        bundle.writestr("methodology.md", (Path(__file__).resolve().parents[3] / "docs" / "ghost-population.md").read_bytes())
    return archive.getvalue()
