"""Read-only access to the offline Ghost Population run."""

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import Response

from app.ghost_population.results import MAX_BUDGET, verification_plan
from app.ghost_population.service import bundle_bytes, occupancy_csv, plan_csv

router = APIRouter()


def snapshot(request: Request):
    try:
        return request.app.state.ghost.get()
    except FileNotFoundError as exc:
        raise HTTPException(503, "The Ghost Population dataset is missing. Place the six mission CSVs in the configured dataset folder.") from exc
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


Snapshot = Annotated[dict, Depends(snapshot)]
Budget = Annotated[int, Query(ge=0, le=MAX_BUDGET)]
SiteList = Annotated[list[str] | None, Query()]
Split = Literal["CAL", "BLIND"]


@router.get("/overview")
def overview(data: Snapshot):
    return data["overview"]


@router.get("/data-quality")
def data_quality(data: Snapshot):
    return data["data_quality"]


@router.get("/coverage")
def coverage(data: Snapshot):
    return data["coverage"]


@router.get("/trends")
def trends(data: Snapshot):
    return data["trends"]


@router.get("/attribution")
def attribution(data: Snapshot):
    return data["attribution"]


@router.get("/evaluation")
def evaluation(data: Snapshot):
    return data["evaluation"]


def select_cases(data, split=None, region=None, site_id=None, species_id=None, guild=None, classification=None):
    filters = {"split": split, "region": region, "site_id": site_id, "species_id": species_id,
               "guild": guild, "classification": classification}
    return [row for row in data["occupancy"] if all(not value or row[key] == value for key, value in filters.items())]


@router.get("/occupancy")
def occupancy(data: Snapshot, split: Split | None = None, region: str | None = None, site_id: str | None = None,
              species_id: str | None = None, guild: str | None = None, classification: str | None = None,
              compact: bool = False):
    rows = select_cases(data, split, region, site_id, species_id, guild, classification)
    if not compact:
        return rows
    fields = ("site_id", "species_id", "region", "guild", "split", "conservation_weight", "classification",
              "local_loss_probability", "local_gain_probability", "occupied_both_endpoints",
              "investigation_priority", "utility")
    return [{**{key: row[key] for key in fields}, "waves": [
        {key: wave[key] for key in ("wave", "occupancy_probability", "uncertainty", "valid_surveys",
                                    "raw_detection_rate", "detectability")}
        for wave in row["waves"]]} for row in rows]


@router.get("/investigations")
def investigations(data: Snapshot, split: Split = "BLIND", region: str | None = None):
    return sorted(select_cases(data, split, region), key=lambda row: (-row["utility"], row["site_id"], row["species_id"]))


@router.get("/evidence/{site_id}/{species_id}/{wave}")
def evidence(data: Snapshot, site_id: str, species_id: str, wave: Literal["W0", "W1", "W2", "W3"]):
    rows = select_cases(data, site_id=site_id, species_id=species_id)
    if not rows:
        raise HTTPException(404, "Site and species pair not found")
    return {"case": rows[0], "wave": wave, "surveys": data["evidence"][f"{site_id}/{species_id}/{wave}"]}


@router.get("/verification-plan")
def plan(data: Snapshot, budget: Budget = MAX_BUDGET, required: SiteList = None, excluded: SiteList = None):
    candidates = data["candidates"]
    baseline = data["verification_plan"] if budget == MAX_BUDGET else verification_plan(candidates, budget)
    if not required and not excluded:
        return baseline
    try:
        result = verification_plan(candidates, budget,
                                   required=[site.strip().upper() for site in required or ()],
                                   excluded=[site.strip().upper() for site in excluded or ()])
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    if result["status"] == "optimal":
        previous = {row["site_id"] for row in baseline["selected"]}
        current = {row["site_id"] for row in result["selected"]}
        result["comparison"] = {
            "budget_only_utility": baseline["utility"],
            "utility_difference": max(0.0, baseline["utility"] - result["utility"]),
            "added": sorted(current - previous), "removed": sorted(previous - current),
        }
    return result


@router.get("/verification-sites")
def verification_sites(data: Snapshot):
    return [{key: row[key] for key in ("site_id", "region", "cost")} for row in data["candidates"]]


@router.get("/dashboard")
def dashboard(data: Snapshot):
    return {key: data[key] for key in ("overview", "data_quality", "coverage", "trends", "attribution",
                                       "verification_plan", "evaluation")}


def download(content, filename, media_type="text/csv"):
    return Response(content, media_type=media_type, headers={"Content-Disposition": f'attachment; filename="{filename}"'})


@router.get("/exports/occupancy.csv")
def export_occupancy(data: Snapshot, split: Split | None = None):
    return download(occupancy_csv(data, split), "blind_occupancy_predictions.csv" if split == "BLIND" else "occupancy_predictions.csv")


@router.get("/exports/verification-plan.csv")
def export_plan(data: Snapshot, budget: Budget = MAX_BUDGET, required: SiteList = None, excluded: SiteList = None):
    result = plan(data, budget, required, excluded)
    if result["status"] != "optimal":
        raise HTTPException(422, "No feasible plan at this budget")
    return download(plan_csv(result), "field_verification_plan.csv")


@router.get("/exports/mission.zip")
def export_bundle(data: Snapshot):
    return download(bundle_bytes(data), "ghost_population_mission.zip", "application/zip")
