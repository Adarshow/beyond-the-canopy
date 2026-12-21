"""Independently cross-check the mission outputs and exact field-plan objective."""

from collections import Counter
from itertools import product
from math import isclose, prod

from .data import REGIONS, SCHEMAS, WAVES
from .results import MAX_BUDGET, MIN_REGION


def budget_frontier(candidates, maximum=MAX_BUDGET):
    """Solve regional knapsacks by cost, then combine them under the overall cap."""
    total = {0: 0.0}
    for region in REGIONS:
        states = {(0, 0): 0.0}
        for candidate in (row for row in candidates if row["region"] == region):
            for (cost, count), utility in list(states.items()):
                spend = cost + candidate["cost"]
                if spend <= maximum:
                    key = (spend, min(MIN_REGION, count + 1))
                    states[key] = max(states.get(key, -float("inf")), utility + candidate["utility"])
        combined = {}
        for before, value in total.items():
            for (cost, count), utility in states.items():
                if count == MIN_REGION and before + cost <= maximum:
                    spend = before + cost
                    combined[spend] = max(combined.get(spend, -float("inf")), value + utility)
        total = combined
    return [max((utility for cost, utility in total.items() if cost <= budget), default=None)
            for budget in range(maximum + 1)]


def verify_snapshot(data):
    checks = []

    def check(identifier, passed, evidence):
        checks.append({"id": identifier, "status": "pass" if passed else "fail", "evidence": evidence})

    sites = {row["site_id"]: row for row in data["cleaned"]["sites"]}
    species = {row["species_id"] for row in data["cleaned"]["species"]}
    cal = {site for site, row in sites.items() if row["split"] == "CAL"}
    blind = sites.keys() - cal
    cases = data["occupancy"]
    keys = [(case["site_id"], case["species_id"], row["wave"]) for case in cases for row in case["waves"]]
    blind_count = sum(sites[site]["split"] == "BLIND" for site, _, _ in keys)
    overview = data["overview"]
    check("cleaned_source_reconciliation", all(
        data["data_quality"][table]["source_rows"] == data["data_quality"][table]["unique_rows"]
        + data["data_quality"][table]["duplicate_rows"] for table in SCHEMAS
    ), {"source_tables": len(SCHEMAS), "unique_detector_rows": data["data_quality"]["detector_outputs"]["unique_rows"]})
    check("complete_occupancy_panel",
          len(keys) == overview["predictions"] and blind_count == overview["blind_predictions"]
          and len(keys) == len(set(keys)) and set(keys) == set(product(sites, species, WAVES)),
          {"predictions": len(keys), "blind_predictions": blind_count})
    folds = data["evaluation"]["folds"]
    held = Counter(site for fold in folds for site in fold["validation"])
    check("cal_blind_separation", set(held) == cal and all(count == 1 for count in held.values())
          and all(set(fold["validation"]).isdisjoint(fold["train"])
                  and set(fold["validation"]) | set(fold["train"]) == cal for fold in folds)
          and all(case["split"] == sites[case["site_id"]]["split"]
                  and all((row["reference_occupied"] is None) == (case["site_id"] in blind) for row in case["waves"])
                  for case in cases),
          {"cal_sites": len(cal), "blind_sites": len(blind), "grouped_folds": len(folds)})

    normalized, likelihoods, eligible_count = True, True, 0
    for case in cases:
        endpoint_values = [case[key] for key in ("local_loss_probability", "local_gain_probability",
                                                "occupied_both_endpoints", "absent_both_endpoints")]
        normalized &= all(0 <= p <= 1 for p in endpoint_values) and isclose(sum(endpoint_values), 1)
        for row in case["waves"]:
            normalized &= 0 <= row["occupancy_probability"] <= 1 and 0 <= row["uncertainty"] <= 1 + 1e-12
            if overview["bootstrap_replicates"]:
                band = row["interval"]
                normalized &= band is not None and 0 <= band[0] <= band[1] <= 1
            evidence = data["evidence"][f"{case['site_id']}/{case['species_id']}/{row['wave']}"]
            usable = [survey for survey in evidence if survey["used"]]
            eligible_count += len(usable)
            row_ok = all(survey["used"] == (survey["status"] == "active" and survey["reported_detection"] is not None)
                         and ((survey["p1"] is not None and survey["p0"] is not None) if survey["used"]
                              else (survey["p1"] is None and survey["p0"] is None)) for survey in evidence)
            likelihoods &= row_ok and len(usable) == row["valid_surveys"] and (
                not usable or all(0 <= survey["p1"] <= 1 and 0 <= survey["p0"] <= 1 for survey in usable)
            )
            if row_ok:
                likelihoods &= isclose(row["detectability"], 1 - prod(1 - s["p1"] for s in usable), abs_tol=1e-12)
                likelihoods &= isclose(row["false_alarm"], 1 - prod(1 - s["p0"] for s in usable), abs_tol=1e-12)

    check("normalized_probabilities", normalized, {"bootstrap_refits": overview["bootstrap_replicates"]})
    check("eligible_survey_likelihoods", likelihoods and eligible_count == data["data_quality"]["evidence"]["usable"],
          {"eligible_survey_species_rows": eligible_count})
    plan = data["verification_plan"]
    selected = plan["selected"]
    counts = Counter(row["region"] for row in selected)
    frontier = budget_frontier(data["candidates"])
    optimum = frontier[plan["budget"]]
    computed_utility = sum(row["utility"] for row in selected)
    check("budget_and_regional_constraints",
          plan["status"] == "optimal" and len({row["site_id"] for row in selected}) == len(selected)
          and all(row["site_id"] in blind and row["cost"] == sites[row["site_id"]]["audit_cost"]
                  and row["region"] == sites[row["site_id"]]["region"] for row in selected)
          and sum(row["cost"] for row in selected) == plan["spent"] <= plan["budget"] <= MAX_BUDGET
          and all(counts[region] >= MIN_REGION for region in REGIONS),
          {"spent": plan["spent"], "budget": plan["budget"], "sites_by_region": dict(counts)})
    check("independent_optimality", optimum is not None and isclose(computed_utility, optimum, abs_tol=1e-9)
          and isclose(plan["utility"], computed_utility, abs_tol=1e-9),
          {"milp_utility": plan["utility"], "independent_dynamic_programming_utility": optimum})
    score = data["evaluation"]["cross_validation"]
    return {
        "status": "passed" if all(row["status"] == "pass" for row in checks) else "failed",
        "fingerprint": data.get("fingerprint"), "checks": checks,
        "cal_validation": {
            "rows": score["rows"],
            "brier": {name: model["brier"] for name, model in score["models"].items()},
        },
        "budget_frontier": [{"budget": budget, "maximum_utility": value} for budget, value in enumerate(frontier)],
    }
