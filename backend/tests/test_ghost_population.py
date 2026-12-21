import csv
import io
import itertools
import zipfile

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app import config
from app.ghost_population.data import load_data
from app.ghost_population.model import Panel, fit, infer_paths
from app.ghost_population.results import verification_plan
from app.ghost_population.service import build_snapshot
from app.ghost_population.survey_design import survey_update
from app.ghost_population.verification import budget_frontier
from app.main import create_app


def test_exact_path_inference_with_no_evidence():
    empty = np.zeros((1, 4))
    rates = np.full((1, 4), .2)
    occupancy, endpoints = infer_paths(np.array([.75]), rates, rates, empty, empty)
    np.testing.assert_allclose(occupancy, [[.75, .65, .59, .554]])
    np.testing.assert_allclose(endpoints.sum(axis=1), [1])
    assert endpoints[0, 0] == pytest.approx(.75 * (1 - (.5 + .5 * .6 ** 3)))
    last_detection = empty.copy()
    last_detection[0, -1] = np.log(8)
    updated, new_endpoints = infer_paths(np.array([.75]), rates, rates, empty, last_detection)
    assert updated[0, 0] > occupancy[0, 0]
    assert new_endpoints[0, 0] < endpoints[0, 0]


def test_audit_optimizer_matches_exhaustive_search():
    candidates = [
        {"site_id": f"S{i}", "region": region, "cost": (i % 3) + 1, "utility": (i + 1) / 10}
        for i, region in enumerate(["NORTH"] * 3 + ["CENTRAL"] * 3 + ["SOUTH"] * 3)
    ]
    budget = 13
    expected = max(
        sum(row["utility"] for row in group)
        for size in range(6, 10) for group in itertools.combinations(candidates, size)
        if sum(row["cost"] for row in group) <= budget
        and all(sum(row["region"] == r for row in group) >= 2 for r in ("NORTH", "CENTRAL", "SOUTH"))
    )
    result = verification_plan(candidates, budget)
    assert result["status"] == "optimal" and all(result["constraints"].values())
    assert result["utility"] == pytest.approx(expected)
    assert verification_plan(candidates, 8)["minimum_budget"] == 9
    assert verification_plan(candidates, 8)["status"] == "infeasible"
    frontier = budget_frontier(candidates)
    assert frontier[8] is None and frontier[13] == pytest.approx(expected)


def test_survey_information_accounts_for_false_alarms():
    ideal = survey_update(.5, 1, 0)
    assert ideal["gain_bits"] == 1
    assert (ideal["posterior_if_positive"], ideal["posterior_if_negative"]) == (1, 0)
    uninformative = survey_update(.4, .3, .3)
    assert uninformative["gain_bits"] == pytest.approx(0)
    assert uninformative["posterior_if_positive"] == pytest.approx(.4)
    noisy = survey_update(.5, .8, .5)
    precise = survey_update(.5, .8, .1)
    assert noisy["gain_bits"] < precise["gain_bits"]


def test_optimizer_respects_site_access_constraints():
    candidates = [
        {"site_id": f"S{i}", "region": region, "cost": (i % 3) + 1, "utility": (i + 1) / 10}
        for i, region in enumerate(["NORTH"] * 3 + ["CENTRAL"] * 3 + ["SOUTH"] * 3)
    ]
    plan = verification_plan(candidates, 13, required=["S0"], excluded=["S7"])
    selected = {row["site_id"] for row in plan["selected"]}
    assert "S0" in selected and "S7" not in selected
    assert plan["minimum_budget"] == 10 and all(plan["constraints"].values())
    blocked = verification_plan(candidates, 30, excluded=["S6", "S7"])
    assert blocked["status"] == "infeasible" and blocked["blocked_regions"] == ["SOUTH"]
    with pytest.raises(ValueError, match="both required and excluded"):
        verification_plan(candidates, required=["S0"], excluded=["S0"])


@pytest.fixture(scope="module")
def mission():
    if not config.GHOST_DATASETS.is_dir():
        pytest.skip("The supplementary mission CSVs are absent")
    return build_snapshot(config.GHOST_DATASETS, replicates=2)


def test_mission_panel_and_held_out_scoring(mission):
    data = load_data(config.GHOST_DATASETS)
    quality = mission["data_quality"]
    assert quality["detector_outputs"]["unique_rows"] == 57_600
    assert quality["detector_outputs"]["duplicate_rows"] == 1_037
    assert quality["survey_status"] == {"active": 5226, "zero_uptime": 443, "invalid_uptime": 34, "missing_uptime": 57}
    assert quality["evidence"]["usable"] == 51_992
    assert quality["evidence"]["contradictory_positives"] == 157
    panel = Panel(data)
    with pytest.raises(ValueError, match="CAL sites only"):
        fit(panel, {next(iter(set(data.sites) - data.cal_sites)): 1})
    held = []
    for fold in mission["evaluation"]["folds"]:
        training, validation = set(fold["train"]), set(fold["validation"])
        assert training.isdisjoint(validation) and len(training) == 48 and len(validation) == 12
        assert training | validation == data.cal_sites
        held.extend(validation)
    assert len(held) == len(set(held)) == 60
    metrics = mission["evaluation"]["cross_validation"]["models"]
    assert metrics["dynamic"]["brier"] < metrics["independent"]["brier"] < metrics["naive"]["brier"]
    assert mission["overview"]["predictions"] == 4800
    assert mission["overview"]["blind_predictions"] == 2400
    for case in mission["occupancy"]:
        assert 0 <= case["local_loss_probability"] <= 1
        assert case["local_loss_probability"] + case["local_gain_probability"] + case["occupied_both_endpoints"] + case["absent_both_endpoints"] == pytest.approx(1)
        for wave in case["waves"]:
            assert 0 <= wave["occupancy_probability"] <= 1
            assert 0 <= wave["interval"][0] <= wave["interval"][1] <= 1
            assert (wave["reference_occupied"] is None) == (case["split"] == "BLIND")


def test_api_evidence_and_exports(tmp_path, mission, monkeypatch):
    app = create_app(database=tmp_path / "test.sqlite", artifacts=tmp_path)
    monkeypatch.setattr(app.state.ghost, "get", lambda: {**mission, "fingerprint": "test"})
    with TestClient(app) as client:
        dashboard = client.get("/api/ghost/dashboard").json()
        assert dashboard["verification_plan"]["spent"] == 30
        cases = client.get("/api/ghost/occupancy?compact=true&split=BLIND&region=SOUTH").json()
        assert len(cases) == 200
        row = cases[0]
        evidence = client.get(f"/api/ghost/evidence/{row['site_id']}/{row['species_id']}/W3").json()
        surveys = evidence["surveys"]
        assert len(surveys) == 12 and evidence["wave"] == "W3"
        assert all(s["used"] == (s["status"] == "active" and s["reported_detection"] is not None) for s in surveys)
        assert client.get("/api/ghost/verification-plan?budget=5").json()["status"] == "infeasible"
        plan = client.get("/api/ghost/verification-plan?budget=17").json()
        assert plan["spent"] <= 17 and all(plan["constraints"].values())
        assert client.get("/api/ghost/exports/verification-plan.csv?budget=5").status_code == 422
        initial = dashboard["verification_plan"]
        neglected = initial["selected"][0]
        in_plan = {row["site_id"] for row in initial["selected"]}
        field_sites = client.get("/api/ghost/verification-sites").json()
        forced = next(row["site_id"] for row in field_sites if row["site_id"] not in in_plan)
        scenario = {"excluded": neglected["site_id"], "required": forced}
        response = client.get("/api/ghost/verification-plan", params=scenario)
        assert response.status_code == 200, response.text
        scenario_plan = response.json()
        assert scenario_plan["status"] == "optimal"
        assert forced in scenario_plan["comparison"]["added"]
        assert neglected["site_id"] in scenario_plan["comparison"]["removed"]
        assert all(len(row["survey_options"]) == 2 for row in scenario_plan["selected"])
        assert client.get("/api/ghost/verification-plan?required=CAL-only").status_code == 422
        exported = client.get("/api/ghost/exports/verification-plan.csv", params=scenario)
        field_rows = list(csv.DictReader(io.StringIO(exported.text)))
        assert all(row["suggested_modality"] in {"audio", "camera"} for row in field_rows)
        assert {row["site_id"] for row in field_rows if row["required_site"] == "True"} == {forced}
        verification = client.get("/api/judging").json()
        assert verification["schema_version"] == 1
        assert verification["ghost_population"]["status"] == "passed"
        assert verification["public_media_rehearsal"]["status"] == "unavailable"
        with zipfile.ZipFile(io.BytesIO(client.get("/api/ghost/exports/mission.zip").content)) as bundle:
            assert bundle.testzip() is None
            assert "verification.json" in bundle.namelist()
            predictions = list(csv.DictReader(io.TextIOWrapper(bundle.open("blind_occupancy_predictions.csv"))))
            assert len(predictions) == 2400 and all(row["split"] == "BLIND" and not row["reference_occupied"] for row in predictions)
            assert len(list(csv.DictReader(io.TextIOWrapper(bundle.open("field_verification_plan.csv"))))) == len(
                dashboard["verification_plan"]["selected"]
            )
            assert len(list(csv.DictReader(io.TextIOWrapper(bundle.open("calibrated_observations.csv"))))) == 51_992
