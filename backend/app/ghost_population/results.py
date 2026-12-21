"""Scientific evidence, regional summaries and constrained field planning."""

from collections import Counter, defaultdict

import numpy as np
from scipy.optimize import Bounds, LinearConstraint, milp
from scipy.special import xlogy

from .data import HABITAT, REGIONS, WAVES
from .evaluation import LOSS_DETECTABILITY, LOSS_THRESHOLD

MAX_BUDGET = 30
MIN_REGION = 2
CLASSIFICATIONS = {
    "likely_genuine_loss": "Likely local loss",
    "ghost_population": "Potential ghost population",
    "misleading_increase": "Misleading increase",
    "likely_genuine_gain": "Likely local gain",
    "stable_presence": "Stable presence",
    "uncertain": "Uncertain",
}


def classify(waves, loss, gain, continued):
    first, last = waves[0], waves[-1]
    raw_first, raw_last = first["raw_detection_rate"], last["raw_detection_rate"]
    if loss >= LOSS_THRESHOLD and last["detectability"] >= LOSS_DETECTABILITY:
        return "likely_genuine_loss"
    if raw_first is not None and raw_last is not None:
        raw_change = raw_last - raw_first
        if raw_change <= -.10 and continued >= .65 and last["detectability"] < first["detectability"]:
            return "ghost_population"
        corrected_change = last["occupancy_probability"] - first["occupancy_probability"]
        if raw_change >= .10 and abs(corrected_change) < .15 and gain < .30:
            return "misleading_increase"
    if gain >= .75:
        return "likely_genuine_gain"
    return "stable_presence" if continued >= .75 else "uncertain"


def monitoring(data):
    groups = defaultdict(Counter)
    for survey in data.surveys.values():
        site = data.sites[survey["site_id"]]
        for split in ("ALL", site["split"]):
            for modality in ("all", survey["modality"]):
                group = groups[site["region"], survey["wave"], split, modality]
                status = survey["status"]
                group[status] += 1
                if survey["uptime_ratio"] is not None:
                    group["scheduled_minutes"] += survey["scheduled_minutes"]
                    group["active_minutes"] += survey["active_minutes"]
    coverage = []
    for (region, wave, split, modality), counts in sorted(groups.items()):
        scheduled = counts["scheduled_minutes"]
        coverage.append({
            "region": region, "wave": wave, "split": split, "modality": modality,
            "uptime": counts["active_minutes"] / scheduled if scheduled else None,
            **{k: counts[k] for k in ("scheduled_minutes", "active_minutes", "active", "zero_uptime",
                                     "missing_uptime", "invalid_uptime")},
        })
    return coverage


def build_cases(panel, inference, intervals):
    data = panel.data
    coverage = defaultdict(Counter)
    for row in data.surveys.values():
        stats = coverage[row["site_id"], row["wave"]]
        stats["scheduled_surveys"] += 1
        stats[f"{row['status']}_surveys"] += 1
        if row["uptime_ratio"] is not None:
            stats["active_minutes"] += row["active_minutes"]
            stats["scheduled_minutes"] += row["scheduled_minutes"]

    entropy = -(xlogy(inference.occupancy, inference.occupancy)
                + xlogy(1 - inference.occupancy, 1 - inference.occupancy)) / np.log(2)
    cases = []
    for series, (site, species, _) in enumerate(panel.keys[::len(WAVES)]):
        waves = []
        for t, wave in enumerate(WAVES):
            index = series * len(WAVES) + t
            usable, positives = int(panel.opportunities[index]), int(panel.positives[index])
            stats = coverage[site, wave]
            waves.append({
                "wave": wave, "occupancy_probability": float(inference.occupancy[series, t]),
                "uncertainty": float(entropy[series, t]),
                "interval": intervals["occupancy"][:, series, t].tolist() if intervals else None,
                "valid_surveys": usable, "positive_surveys": positives,
                "scheduled_surveys": stats["scheduled_surveys"], "active_surveys": stats["active_surveys"],
                "zero_uptime_surveys": stats["zero_uptime_surveys"],
                "missing_uptime_surveys": stats["missing_uptime_surveys"],
                "invalid_uptime_surveys": stats["invalid_uptime_surveys"],
                "missing_detector_surveys": stats["active_surveys"] - usable,
                "uptime": stats["active_minutes"] / stats["scheduled_minutes"] if stats["scheduled_minutes"] else None,
                "raw_detection_rate": positives / usable if usable else None,
                "detectability": float(inference.detectability[index]), "false_alarm": float(inference.false_alarm[index]),
                "log_bayes_factor": float(inference.log_bayes_factor[index]),
                "habitat": {k: data.habitat.get((site, wave), {}).get(k) for k in HABITAT},
                "reference_occupied": data.reference.get((site, species, wave)),
                "evidence_status": "no_evidence" if not usable else
                    "strong" if abs(inference.log_bayes_factor[index]) >= np.log(5) else
                    "moderate" if abs(inference.log_bayes_factor[index]) >= np.log(2) else "weak",
            })
        loss, gain, continued, absent = map(float, inference.endpoints[series])
        classification = classify(waves, loss, gain, continued)
        first, last = waves[0], waves[-1]
        apparent = (continued if classification == "ghost_population" else
                    1 - gain if classification == "misleading_increase" else 0)
        components = {
            "uncertainty": last["uncertainty"], "local_loss": loss,
            "misleading_trend": apparent, "monitoring_deficit": 1 - last["detectability"],
        }
        utility = sum(components[k] * weight for k, weight in {
            "uncertainty": .40, "local_loss": .30, "misleading_trend": .20, "monitoring_deficit": .10,
        }.items())
        cases.append({
            **{k: data.sites[site][k] for k in ("site_id", "region", "split", "audit_cost")},
            **{k: data.species[species][k] for k in ("species_id", "guild", "conservation_weight")},
            "classification": classification, "local_loss_probability": loss, "local_gain_probability": gain,
            "occupied_both_endpoints": continued, "absent_both_endpoints": absent,
            "loss_interval": intervals["loss"][:, series].tolist() if intervals else None,
            "investigation_priority": "high" if utility >= .45 else "medium" if utility >= .25 else "low",
            "utility": utility, "utility_components": components, "waves": waves,
            "habitat_change": {k: last["habitat"][k] - first["habitat"][k]
                               for k in HABITAT if first["habitat"][k] is not None and last["habitat"][k] is not None},
        })
    return cases


def richness_trends(cases):
    result = []
    for split in ("CAL", "BLIND", "ALL"):
        for region in (*REGIONS, "ALL"):
            selected = [case for case in cases if split in ("ALL", case["split"]) and region in ("ALL", case["region"])]
            sites = {case["site_id"] for case in selected}
            if not sites:
                continue
            for t, wave in enumerate(WAVES):
                rows = [case["waves"][t] for case in selected]
                result.append({
                    "split": split, "region": region, "wave": wave, "sites": len(sites),
                    "detected_richness": sum(w["positive_surveys"] > 0 for w in rows) / len(sites),
                    "expected_richness": sum(w["occupancy_probability"] for w in rows) / len(sites),
                    "reference_richness": sum(w["reference_occupied"] for w in rows) / len(sites) if split == "CAL" else None,
                    "pairs_without_evidence": sum(w["valid_surveys"] == 0 for w in rows),
                    "mean_detectability": float(np.mean([w["detectability"] for w in rows])),
                    "mean_false_alarm": float(np.mean([w["false_alarm"] for w in rows])),
                })
    return result


def attribution(cases, end_wave="W3"):
    """Symmetric decomposition of the modeled change in detected richness."""
    output = []
    for region in (*REGIONS, "ALL"):
        selected = [c for c in cases if c["split"] == "BLIND" and region in ("ALL", c["region"])]
        sites = {c["site_id"] for c in selected}
        if not sites:
            continue
        both = [(c["waves"][0], c["waves"][WAVES.index(end_wave)]) for c in selected]

        def expected(occupancy_wave, monitoring_wave):
            return sum(
                a["occupancy_probability"] * b["detectability"] + (1 - a["occupancy_probability"]) * b["false_alarm"]
                for a, b in ((pair[occupancy_wave], pair[monitoring_wave]) for pair in both)
            ) / len(sites)

        baseline, followup = expected(0, 0), expected(1, 1)
        fixed_monitoring, fixed_occupancy = expected(1, 0), expected(0, 1)
        output.append({
            "region": region, "end_wave": end_wave, "baseline_expected_detections": baseline,
            "followup_expected_detections": followup, "followup_with_baseline_monitoring": fixed_monitoring,
            "monitoring_component": ((fixed_occupancy - baseline) + (followup - fixed_monitoring)) / 2,
            "occupancy_component": ((fixed_monitoring - baseline) + (followup - fixed_occupancy)) / 2,
        })
    return output


def field_candidates(cases, survey_design):
    by_site = defaultdict(list)
    for case in cases:
        if case["split"] == "BLIND":
            by_site[case["site_id"]].append(case)
    candidates = []
    for site, group in by_site.items():
        denom = sum(c["conservation_weight"] for c in group)
        weighted_utility = sum(c["conservation_weight"] * c["utility"] for c in group) / denom
        ranked = sorted(group, key=lambda c: (-c["conservation_weight"] * c["utility"], c["species_id"]))
        drivers = {
            "uncertainty": "Uncertain W3 occupancy",
            "local_loss": "Evidence of endpoint occupancy loss",
            "misleading_trend": "Conflicting raw and corrected trends",
            "monitoring_deficit": "Low W3 survey detectability",
        }
        weights = dict(zip(drivers, (.40, .30, .20, .10)))
        candidates.append({
            "site_id": site, "region": group[0]["region"], "cost": group[0]["audit_cost"],
            "utility": weighted_utility,
            "survey_options": survey_design.get(site, []),
            "priority_species": [
                {"species_id": c["species_id"], "classification": c["classification"],
                 "conservation_weight": c["conservation_weight"],
                 "reason": drivers[max(weights, key=lambda key: weights[key] * c["utility_components"][key])]}
                for c in ranked[:3]
            ],
        })
    return candidates


def verification_plan(candidates, budget=MAX_BUDGET, *, required=(), excluded=()):
    if not 0 <= budget <= MAX_BUDGET:
        raise ValueError(f"Budget must be between 0 and {MAX_BUDGET}")
    required, excluded = set(required), set(excluded)
    if required & excluded:
        raise ValueError("A site cannot be both required and excluded.")
    unknown = (required | excluded) - {c["site_id"] for c in candidates}
    if unknown:
        raise ValueError(f"Only BLIND sites are eligible. Unknown or ineligible: {', '.join(sorted(unknown))}.")
    scenario = {"required": sorted(required), "excluded": sorted(excluded)}
    candidates = [row for row in candidates if row["site_id"] not in excluded]
    costs = np.array([c["cost"] for c in candidates], dtype=float)
    utilities = np.array([c["utility"] for c in candidates])
    membership = np.array([[c["region"] == r for c in candidates] for r in REGIONS], dtype=bool)
    locked = np.array([c["site_id"] in required for c in candidates], dtype=bool)
    blocked = [region for region, mask in zip(REGIONS, membership, strict=True) if mask.sum() < MIN_REGION]
    minimum = None
    if not blocked:
        minimum = int(costs[locked].sum())
        for mask in membership:
            needed = max(0, MIN_REGION - int((mask & locked).sum()))
            minimum += int(sum(sorted(costs[mask & ~locked])[:needed]))
    if minimum is None or budget < minimum:
        return {"status": "infeasible", "budget": budget, "minimum_budget": minimum, "selected": [],
                "blocked_regions": blocked, **scenario}
    solution = milp(-utilities, integrality=np.ones(len(candidates)), bounds=Bounds(locked, 1),
                    constraints=LinearConstraint(np.vstack([costs, membership]),
                                                 [-np.inf, *([MIN_REGION] * len(REGIONS))],
                                                 [budget, *([np.inf] * len(REGIONS))]),
                    options={"mip_rel_gap": 0})
    if not solution.success or solution.x is None:
        raise RuntimeError("Field verification optimization did not reach a certified optimum")
    selected = sorted((c for c, x in zip(candidates, solution.x) if x > .5),
                      key=lambda c: (-c["utility"] / c["cost"], c["site_id"]))
    counts = {r: sum(c["region"] == r for c in selected) for r in REGIONS}
    spent = sum(c["cost"] for c in selected)
    selected_ids = {c["site_id"] for c in selected}
    checks = {"within_budget": spent <= budget, "unique_sites": len(selected_ids) == len(selected),
              "site_constraints": required <= selected_ids and not (excluded & selected_ids),
              "regional_minimum": all(n >= MIN_REGION for n in counts.values())}
    if not all(checks.values()):
        raise RuntimeError("The optimized field plan failed constraint verification")
    return {"status": "optimal", "budget": budget, "minimum_budget": minimum, "spent": spent,
            "remaining": budget - spent, "utility": sum(c["utility"] for c in selected),
            "region_counts": counts, "constraints": checks, "selected": selected, **scenario}
